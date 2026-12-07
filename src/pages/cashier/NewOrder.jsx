import useCustomerLanguage from '../../hooks/useCustomerLanguage'
import { orderLocationLabel } from '../../utils/orderLocation'
import { counterDefaultOrderType, changeCounterCartType } from '../../utils/counterOrderType'
import CounterIdentifierFields from '../../components/cashier/CounterIdentifierFields'
import { hasSavedTableVisitTools } from '../../utils/deploymentFeatures'
import { cartLineId, moveCartQuantity } from '../../utils/cartOrderType'
import OrderTypeSelector from '../../components/common/OrderTypeSelector'
import OrderTypeBadge from '../../components/common/OrderTypeBadge'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Button from '../../components/common/Button'
import PosDialog from '../../components/common/PosDialog'
import MenuAvailabilityControl from '../../components/common/MenuAvailabilityControl'
import ConfirmationDialog from '../../components/common/ConfirmationDialog'
import useAdminAuth from '../../hooks/useAdminAuth'
import useShopSettings from '../../hooks/useShopSettings'
import useCounterOrderDraft from '../../hooks/useCounterOrderDraft'
import { isDefinitiveOrderRejection } from '../../utils/orderSubmission'
import SectionHeading from '../../components/common/SectionHeading'
import StatePanel from '../../components/common/StatePanel'
import { createSupabaseCashierOrder, getSupabaseCashierOrderSetup } from '../../services/adminApiService'
import { formatCurrency } from '../../utils/currency'
import { getImageSource, useImageFallback } from '../../utils/image'
import { parseCounterVoiceOrder } from '../../utils/counterVoiceDraft'
import { buildVoiceMenu } from '../../utils/voiceMenuMatch'
import { mandarinSoundKey } from '../../utils/voicePhonetics'
import { browserVoiceProvider, CANTONESE_VOICE_LANGUAGE, VOICE_RECORDING_LIMIT_MS, voiceTranscripts } from '../../utils/voiceTranscription'
import { createLocalVoiceRecognition, localVoiceModels, LOCAL_MIXED_LANGUAGE } from '../../utils/localVoiceTranscription'
import { LOCAL_VOICE_DEFAULT, LOCAL_VOICE_LARGE } from '../../utils/localVoiceModels'
import LocalVoiceDiagnostics from '../../components/cashier/LocalVoiceDiagnostics'

import CounterOptionsDialog from '../../components/cashier/CounterOptionsDialog'
import OptionSummary from '../../components/common/OptionSummary'
import { orderAmounts, resolveOptions, roundMoney } from '../../../server/src/posRules'

const quickDishesKey = 'dineos.counter.quickDishes'
const quickNotes = [['不要葱', 'No spring onions'], ['不要辣', 'No chilli'], ['少辣', 'Less spicy']]

function readQuickDishes() {
  try {
    const saved = JSON.parse(localStorage.getItem(quickDishesKey) ?? '[]')
    return Array.isArray(saved) ? saved.filter(id => typeof id === 'string').slice(0, 12) : []
  } catch { return [] }
}

function NewOrder() {
  const { t: uiText } = useCustomerLanguage()

  const [searchParams] = useSearchParams()
  const { authUser } = useAdminAuth()
  const { settings: shopSettings, isLoading: shopSettingsLoading, error: shopSettingsError } = useShopSettings()
  const browserVoiceAllowed = !shopSettingsLoading && !shopSettingsError && shopSettings?.cashierBrowserVoiceEnabled === true
  const actorId = authUser?.id
  const activeActor = useRef(actorId)
  activeActor.current = actorId
  const { draft, isLocked, storageWarning, updateDraft, prepareRequest, markUncertain, rejectRequest, completeRequest, discardDamagedDraft } = useCounterOrderDraft(actorId, searchParams.get('walkIn') === '1' ? 'walk-in' : searchParams.get('tableId') || '')
  const { tableId: selectedTableId, customerNickname, cart } = draft
  const defaultOrderType = counterDefaultOrderType(draft)
  const hasPendingRequest = Boolean(draft.request)
  const [restored] = useState(Object.keys(cart).length > 0)
  const [isDiscarding, setIsDiscarding] = useState(false)
  const [setup, setSetup] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [search, setSearch] = useState('')
  const [quickDishIds, setQuickDishIds] = useState(readQuickDishes)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [voiceText, setVoiceText] = useState('')
  const [voiceChoices, setVoiceChoices] = useState({})
  const [voiceLanguage, setVoiceLanguage] = useState('')
  const [availableVoiceModels, setAvailableVoiceModels] = useState([])
  const [voiceModel, setVoiceModel] = useState(LOCAL_VOICE_DEFAULT)
  const [voiceHints, setVoiceHints] = useState(false)
  const [voiceAlternatives, setVoiceAlternatives] = useState(null)
  const [voiceElapsed, setVoiceElapsed] = useState(0)
  const [voiceTiming, setVoiceTiming] = useState(null)
  const [voiceDiagnosticEnabled, setVoiceDiagnosticEnabled] = useState(false)
  const [voiceDiagnostic, setVoiceDiagnostic] = useState(null)
  const [voiceTableApproved, setVoiceTableApproved] = useState(false)
  const [voiceEdits, setVoiceEdits] = useState({})
  const [voiceError, setVoiceError] = useState('')
  const [voicePhase, setVoicePhase] = useState('idle')
  const listening = voicePhase !== 'idle'
  const [cartFeedback, setCartFeedback] = useState(null)
  const cartFeedbackSequence = useRef(0)
  useEffect(() => {
    if (!cartFeedback) return
    const timeout = window.setTimeout(() => setCartFeedback(null), 1000)
    return () => window.clearTimeout(timeout)
  }, [cartFeedback])
  const recognitionRef = useRef(null)
  const recordingUsesBrowser = useRef(false)
  const voiceClock = useRef(null)
  const heldVoice = useRef(false)
  useEffect(() => () => {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    recognition?.abort()
    globalThis.clearInterval(voiceClock.current)
  }, [])
  useEffect(() => {
    if (browserVoiceAllowed || !recordingUsesBrowser.current || !recognitionRef.current) return
    const recognition = recognitionRef.current
    recognitionRef.current = null
    heldVoice.current = false
    globalThis.clearInterval(voiceClock.current)
    try { recognition.abort() } catch { /* already ended */ }
    setVoicePhase('idle')
  }, [browserVoiceAllowed])
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const check = new AbortController()
    localVoiceModels(check.signal).then(models => {
      if (!check.signal.aborted) setAvailableVoiceModels(models)
    })
    return () => check.abort()
  }, [])
  const [category, setCategory] = useState('All')
  const [optionItem, setOptionItem] = useState(null)
  const [isOrderExpanded, setIsOrderExpanded] = useState(false)
  const [isTableEditing, setIsTableEditing] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [availabilityUpdates, setAvailabilityUpdates] = useState(new Set())
  const [placedOrder, setPlacedOrder] = useState(null)
  const submitting = useRef(false)
  const isEditingDisabled = isSubmitting || isLocked || isLoading || !actorId

  function changeDraft(update) {
    if (submitting.current || isLocked) return false
    return updateDraft((current) => {
      const next = update(current)
      const table = setup?.tables.find((entry) => entry.id === next.tableId)
      if (table && !Object.hasOwn(next, 'expectedTableSessionId')) {
        next.expectedTableSessionId = table.tableSessionId ?? null
        next.tableNumber = String(table.tableNumber)
      }
      return next
    })
  }
  const setCart = (update) => changeDraft((current) => ({ ...current, cart: typeof update === 'function' ? update(current.cart) : update }))
  const setCustomerNickname = (value) => changeDraft((current) => ({ ...current, customerNickname: value }))
  function setSelectedTableId(value) {
    const table = setup?.tables.find((entry) => entry.id === value)
    changeDraft((current) => ({ ...current, tableId: value, expectedTableSessionId: table?.tableSessionId ?? null, tableNumber: String(table?.tableNumber ?? '') }))
  }

  function handleAvailabilityPending(id, pending) {
    setAvailabilityUpdates((current) => {
      const next = new Set(current)
      if (pending) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function handleAvailabilityUpdated(updated) {
    setSetup((current) => current ? { ...current, items: current.items.map((item) => item.id === updated.id ? { ...item, ...updated } : item) } : current)
  }

  async function loadSetup() {
    try {
      setIsLoading(true)
      const result = await getSupabaseCashierOrderSetup()
      setSetup(result)
      setLoadError('')
    } catch (error) {
      setLoadError(error.message || 'Could not load tables and menu. Please try again.')
    } finally { setIsLoading(false) }
  }

  useEffect(() => {
    let active = true
    getSupabaseCashierOrderSetup()
      .then((result) => { if (active) { setSetup(result); setLoadError(''); setIsLoading(false) } })
      .catch((error) => { if (active) { setLoadError(error.message || 'Could not load tables and menu.'); setIsLoading(false) } })
    return () => { active = false }
  }, [])

  const currentTable = selectedTableId === 'walk-in' && setup?.walkInEnabled
    ? { id: 'walk-in', tableNumber: null, tableSessionId: null, isWalkIn: true }
    : setup?.tables.find((table) => table.id === selectedTableId)
  const selectedTable = currentTable ?? (hasPendingRequest ? { id: selectedTableId, tableNumber: draft.tableNumber || '—' } : null)
  const tableVisitChanged = Boolean(!hasPendingRequest && selectedTableId && setup && (!currentTable || (Object.hasOwn(draft, 'expectedTableSessionId') && draft.expectedTableSessionId !== (currentTable.tableSessionId ?? null))))
  const showTableEditor = isTableEditing || !selectedTableId || !currentTable || tableVisitChanged
  const menu = useMemo(() => setup?.items ?? [], [setup])
  const quickDishes = quickDishIds.map(id => menu.find(item => item.id === id)).filter(Boolean)
  function toggleQuickDish(id) {
    const next = quickDishIds.includes(id) ? quickDishIds.filter(savedId => savedId !== id) : [...quickDishIds, id].slice(0, 12)
    setQuickDishIds(next)
    try { localStorage.setItem(quickDishesKey, JSON.stringify(next)) } catch { /* usable for this visit */ }
  }
  const categories = useMemo(() => ['All', ...new Set(menu.map((item) => item.categoryName || 'Other'))], [menu])
  const filtered = menu.filter((item) => {
    const matchesCategory = category === 'All' || (item.categoryName || 'Other') === category
    const matchesSearch = item.name.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim())
    return matchesCategory && matchesSearch
  })
  const validPrice = (price) => price !== null && price !== undefined && String(price).trim() !== '' && Number.isFinite(Number(price)) && Number(price) >= 0 && Number(price) <= 999999.99
  const voiceIndex = useMemo(() => voiceOpen ? buildVoiceMenu(menu, mandarinSoundKey) : null, [voiceOpen, menu])
  const parsedVoice = useMemo(() => voiceIndex ? parseCounterVoiceOrder(voiceText, menu, defaultOrderType, voiceChoices, voiceIndex) : { lines: [], tableNumber: null }, [voiceIndex, voiceText, menu, defaultOrderType, voiceChoices])
  const voiceLines = parsedVoice.lines.map((line, index) => {
    const draftKey = JSON.stringify([index, line.clauseIndex, line.raw, line.item?.id, line.quantity, line.notes])
    return { ...line, ...(line.item ? voiceEdits[draftKey] : {}), draftKey }
  }).filter(line => !voiceEdits[line.draftKey]?.removed)
  const voiceCorrections = [...new Set(voiceLines.flatMap(line =>
    (line.corrections ?? []).map(({ from, to }) => `${from} → ${to}`)))]
  const voiceProvider = browserVoiceProvider()
  const browserVoiceAvailable = browserVoiceAllowed && voiceProvider.available
  const localVoiceReady = availableVoiceModels.length > 0
  const selectedVoiceModel = availableVoiceModels.includes(voiceModel) ? voiceModel : availableVoiceModels[0]
  const voiceModelLabel = model => uiText(model === LOCAL_VOICE_LARGE ? 'Whisper Large V3 Q5 (test)' : 'Whisper Turbo Q5 (default)')
  const selectedVoiceLanguage = browserVoiceAvailable && voiceLanguage && voiceLanguage !== LOCAL_MIXED_LANGUAGE
    ? voiceLanguage : localVoiceReady ? LOCAL_MIXED_LANGUAGE : 'zh-CN'
  const mixedVoice = localVoiceReady && selectedVoiceLanguage === LOCAL_MIXED_LANGUAGE
  const canRecordVoice = mixedVoice || browserVoiceAvailable
  const draftPanelTitle = canRecordVoice ? 'Voice order draft' : 'Order draft'
  const spokenTables = parsedVoice.tableNumber ? (setup?.tables ?? []).filter(table => String(table.tableNumber) === parsedVoice.tableNumber) : []
  const spokenTable = spokenTables.length === 1 ? spokenTables[0] : null
  const voiceTableChange = Boolean(spokenTable && spokenTable.id !== selectedTableId)
  const voiceTableBlocked = Boolean(parsedVoice.tableNumber && (!spokenTable || (voiceTableChange && (Object.keys(cart).length > 0 || !voiceTableApproved))))
  const voiceCanAdd = !voiceTableBlocked && voiceLines.length > 0 && voiceLines.every(line => !line.error && validPrice(line.item.price) && Number.isInteger(line.quantity) && line.quantity > 0 && line.quantity <= 50 && line.notes.length <= 500)
  const voiceSubtotal = voiceLines.reduce((sum, line) => sum + (line.item && validPrice(line.item.price) ? Number(line.item.price) * line.quantity : 0), 0)
  const voiceStatus = voicePhase === 'starting' ? 'Opening microphone…'
    : voicePhase === 'listening' ? 'Listening…'
    : voicePhase === 'processing' ? 'Recognizing speech…'
    : !voiceError && voiceText.trim() ? 'Review the draft before adding it.' : ''

  function showCartFeedback(ids) {
    setCartFeedback({ ids, sequence: ++cartFeedbackSequence.current, actorId })
  }

  function startVoice() {
    if (!canRecordVoice || recognitionRef.current || isEditingDisabled) return
    setVoiceError('')
    setVoiceElapsed(0)
    setVoiceTiming(null)
    setVoiceAlternatives(null)
    setVoiceDiagnostic(null)
    let created
    try {
      created = mixedVoice
        ? { recognition: createLocalVoiceRecognition(globalThis.window, menu, undefined, {
          model: selectedVoiceModel,
          onDiagnostic: import.meta.env.DEV && voiceDiagnosticEnabled ? capture => {
            if (activeActor.current !== actorId) return
            const parsed = typeof capture.text === 'string' ? parseCounterVoiceOrder(capture.text, menu, defaultOrderType, {}, voiceIndex) : null
            const draft = parsed && { tableNumber: parsed.tableNumber, lines: parsed.lines.map(line => ({
              text: line.raw, dish: line.item?.name, quantity: line.quantity, assumedQuantity: line.assumedQuantity,
              notes: line.notes, orderType: line.orderType, error: line.error,
            })) }
            setVoiceDiagnostic({ actorId, capture: { ...capture, draft } })
          } : undefined,
        }), hintsActive: false }
        : voiceProvider.create({ language: selectedVoiceLanguage, menu, useHints: voiceHints })
    } catch {
      setVoiceError('Could not start speech recognition.')
      return
    }
    const { recognition, hintsActive } = created
    const startedAt = performance.now()
    let capturedAt = null
    let processingAt = null
    recognitionRef.current = recognition
    recordingUsesBrowser.current = !mixedVoice
    recognition.onaudiostart = () => {
      if (recognitionRef.current !== recognition) return
      capturedAt = performance.now()
      setVoicePhase(phase => phase === 'starting' ? 'listening' : phase)
    }
    recognition.onaudioend = () => {
      if (recognitionRef.current === recognition) {
        processingAt = performance.now()
        setVoicePhase('processing')
      }
    }
    recognition.onresult = event => {
      if (recognitionRef.current !== recognition) return
      const alternatives = voiceTranscripts(event)
      if (!alternatives.length) return
      const base = mixedVoice ? '' : voiceText.trim()
      const next = [base, alternatives[0]].filter(Boolean).join('\n')
      if (next.length > 1500) { setVoiceError('Voice draft is too long.'); return }
      setVoiceText(next)
      setVoiceChoices({})
      setVoiceEdits({})
      setVoiceTableApproved(false)
      setVoiceAlternatives({ base, alternatives })
      setVoiceTiming({ elapsed: Math.round(performance.now() - (mixedVoice && processingAt !== null ? processingAt : startedAt)), hintsActive, mixedVoice, model: selectedVoiceModel })
    }
    recognition.onerror = ({ error }) => {
      if (recognitionRef.current !== recognition) return
      recognitionRef.current = null
      globalThis.clearInterval(voiceClock.current)
      setVoicePhase('idle')
      const messages = {
        'not-allowed': 'Microphone access was denied.',
        'service-not-allowed': 'This browser blocked the speech recognition service.',
        'audio-capture': 'No microphone input was available.',
        'network': 'Could not connect to the speech recognition service.',
        'no-speech': mixedVoice ? 'Could not understand this clip. Please repeat after recording starts.' : 'No speech was detected. Try speaking after recording starts.',
        'language-not-supported': 'This browser does not support speech recognition for the selected language. You can still type the mixed-language draft.',
        'phrases-not-supported': 'Menu hints are not supported in this mode. Retry without hints.',
        'local-unavailable': 'The local speech model is unavailable. Refresh or type the draft.',
        'local-busy': 'The local speech model is processing another recording. Try again shortly.',
        'local-failed': 'Local speech recognition failed. Try again or type the draft.',
      }
      if (error === 'phrases-not-supported') setVoiceHints(false)
      setVoiceError(`${uiText(messages[error] ?? 'Could not start speech recognition.')} (${error ?? 'unknown'})`)
    }
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return
      recognitionRef.current = null
      globalThis.clearInterval(voiceClock.current)
      setVoicePhase('idle')
    }
    setVoicePhase('starting')
    try {
      recognition.start()
      voiceClock.current = globalThis.setInterval(() => {
        const now = performance.now()
        if (processingAt !== null) {
          if (now - processingAt >= 50000) cancelVoice('Local speech recognition failed. Try again or type the draft.')
          return
        }
        if (capturedAt !== null) setVoiceElapsed(Math.min(15, Math.floor((now - capturedAt) / 1000)))
        if (now - (capturedAt ?? startedAt) >= VOICE_RECORDING_LIMIT_MS) {
          if (mixedVoice && capturedAt !== null) stopVoice('limit')
          else cancelVoice('Voice recording timed out. Try a shorter phrase.')
        }
      }, 250)
    } catch {
      recognitionRef.current = null
      setVoicePhase('idle')
      setVoiceError('Could not record. Check microphone permission or type the draft.')
    }
  }

  function cancelVoice(error = '') {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    globalThis.clearInterval(voiceClock.current)
    try { recognition?.abort() } catch { /* already ended */ }
    setVoicePhase('idle')
    if (error) setVoiceError(error)
  }

  function editVoiceText(text) {
    setVoiceText(text)
    setVoiceChoices({})
    setVoiceEdits({})
    setVoiceTableApproved(false)
    setVoiceError('')
    setVoiceAlternatives(null)
  }

  function stopVoice(reason = 'manual') {
    const recognition = recognitionRef.current
    if (!recognition) return
    setVoicePhase('processing')
    try { if (mixedVoice) recognition.stop(reason); else recognition.stop() } catch {
      recognitionRef.current = null
      globalThis.clearInterval(voiceClock.current)
      try { recognition.abort() } catch { /* already ended */ }
      setVoicePhase('idle')
      setVoiceError('Could not finish recording. Try again or type the draft.')
    }
  }

  function addVoiceDraft() {
    if (isEditingDisabled || listening || !voiceCanAdd || (mixedVoice && voiceError)) return
    const next = { ...cart }
    for (const { item, quantity, notes, orderType } of voiceLines) {
      const id = cartLineId(item.id, notes, [], orderType)
      const existing = next[id]
      if ((existing && existing.notes !== notes) || (existing?.quantity ?? 0) + quantity > 50 || (!existing && Object.keys(next).length >= 30)) {
        setVoiceError('Cannot add this draft. Check existing notes, quantities and cart limits.')
        return
      }
      next[id] = { menuItemId: item.id, name: item.name, quantity: (existing?.quantity ?? 0) + quantity, notes, orderType, selections: [] }
    }
    const applied = changeDraft(current => ({
      ...current, cart: next,
      ...(voiceTableChange && spokenTable ? { tableId: spokenTable.id, tableNumber: String(spokenTable.tableNumber), expectedTableSessionId: spokenTable.tableSessionId ?? null } : {}),
    }))
    if (applied) {
      showCartFeedback(Object.keys(next).filter(id => next[id].quantity > (cart[id]?.quantity ?? 0)))
      setVoiceOpen(false); editVoiceText(''); setSubmitError('')
    }
  }
  const cartItems = Object.entries(cart).map(([lineId, line]) => {
    const item = menu.find((entry) => entry.id === (line.menuItemId ?? lineId))
    let options, invalid = !item || !item.isAvailable || !validPrice(item.price) || line.quantity < 1 || line.quantity > 50
    try { options = resolveOptions(item?.optionGroups ?? [], line.selections ?? []) } catch { invalid = true }
    return { ...item, ...line, id: lineId, menuItemId: item?.id ?? line.menuItemId ?? lineId, orderType: line.orderType ?? 'dine_in', price: roundMoney(Number(item?.price) + (options?.extraPrice ?? 0)), optionSnapshot: options?.optionSnapshot ?? line.optionSnapshot, invalid }
  })
  const hasInvalidItems = cartItems.some((item) => item.invalid)
  const subtotal = hasInvalidItems ? null : roundMoney(cartItems.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0))
  let amounts
  try { if (subtotal !== null) amounts = orderAmounts(subtotal, setup?.settings) } catch { /* blocks sending an oversized bill */ }
  const serviceCharge = amounts?.serviceCharge ?? null
  const sst = amounts?.sst ?? null
  const total = amounts?.grandTotal ?? null
  const hasDifferentItemType = cartItems.some((item) => item.orderType !== defaultOrderType)
  function chooseDefaultType(type) {
    if (isEditingDisabled) return
    changeDraft((current) => ({ ...current, defaultOrderType: type }))
    setSubmitError('')
  }
  function applyTypeToAll() {
    if (isEditingDisabled) return
    const result = changeCounterCartType(cart, defaultOrderType)
    if (!result.error) changeDraft((current) => ({ ...current, cart: result.cart, defaultOrderType }))
    setSubmitError(result.error)
  }
  function addOptionLine(item, options) {
    if (isLocked || submitting.current) return
    const id = cartLineId(item.id, '', options.selections, defaultOrderType)
    let added = false
    const updated = setCart((current) => {
      if ((current[id]?.quantity ?? 0) >= 50) return current
      added = true
      return { ...current, [id]: { ...current[id], menuItemId: item.id, orderType: defaultOrderType, selections: options.selections, optionSnapshot: options.optionSnapshot, name: item.name, notes: current[id]?.notes ?? '', quantity: (current[id]?.quantity ?? 0) + 1 } }
    })
    if (updated && added) showCartFeedback([id])
    setSubmitError('')
  }

  function addMenuItem(item) {
    const id = cartLineId(item.id, '', [], defaultOrderType)
    updateCart(id, (cart[id]?.quantity ?? 0) + 1, item)
  }
  function removeMenuItem(item) {
    const line = cartItems.find((line) => line.menuItemId === item.id && line.orderType === defaultOrderType) ?? cartItems.find((line) => line.menuItemId === item.id)
    if (line) updateCart(line.id, line.quantity - 1)
  }
  function changeType(item, type, quantity = item.quantity) {
    if (isLocked || submitting.current) return
    const lines = Object.entries(cart).map(([id, line]) => ({ ...line, cartItemId: id, menuItemId: line.menuItemId ?? id, specialInstructions: line.notes ?? '' }))
    const result = moveCartQuantity(lines, item.id, quantity, type)
    if (result.error) { setSubmitError(result.error); return }
    setCart(Object.fromEntries(result.items.map((line) => [line.cartItemId, { ...line, notes: line.specialInstructions }])))
    setSubmitError('')
  }

  function updateCart(itemId, quantity, menuItem) {
    if (submitting.current || isLocked) return
    let added = false
    const updated = setCart((current) => {
      added = Math.min(quantity, 50) > (current[itemId]?.quantity ?? 0)
      const next = { ...current }
      if (quantity <= 0) delete next[itemId]
      else next[itemId] = { ...current[itemId], menuItemId: current[itemId]?.menuItemId ?? menuItem?.id, selections: current[itemId]?.selections ?? [], orderType: current[itemId]?.orderType ?? defaultOrderType, quantity: Math.min(quantity, 50), notes: current[itemId]?.notes ?? '', name: menuItem?.name ?? menu.find((item) => item.id === itemId)?.name ?? current[itemId]?.name ?? 'Menu item' }
      return next
    })
    if (updated && added) showCartFeedback([itemId])
    setSubmitError('')
  }

  function updateNotes(itemId, notes) {
    if (isLocked || submitting.current) return
    setCart((current) => ({ ...current, [itemId]: { ...current[itemId], notes } }))
    setSubmitError('')
  }

  async function placeOrder(event) {
    event.preventDefault()
    if (submitting.current || !actorId || draft.recoveryRequired || availabilityUpdates.size > 0 || (!hasPendingRequest && (isLoading || tableVisitChanged || !selectedTable || cartItems.length === 0 || hasInvalidItems || !Number.isFinite(total)))) return
    if (recognitionRef.current) cancelVoice()
    submitting.current = true
    setIsSubmitting(true)
    setSubmitError('')
    let request
    try {
      request = prepareRequest(setup?.settingsRevision, currentTable?.tableSessionId ?? null)
      const result = await createSupabaseCashierOrder({ ...request.payload, requestId: request.requestId })
      if (!result?.order?.id) throw new Error('We could not confirm your last submission. Retry this same order before making changes.')
      if (activeActor.current !== actorId) return
      const tableNumber = selectedTable?.tableNumber ?? draft.tableNumber
      if (completeRequest(request.requestId)) setPlacedOrder({ ...result.order, tableNumber, tableId: request.payload.tableId, actorId })
    } catch (error) {
      if (activeActor.current !== actorId) return
      if (request) {
        if (isDefinitiveOrderRejection(error)) rejectRequest(request.requestId)
        else markUncertain(request.requestId)
      }
      setSubmitError(error.message || 'Could not place this order. Please try again.')
    } finally {
      submitting.current = false
      setIsSubmitting(false)
    }
  }

  const orderItemsContent = <>
          <div className="space-y-3">{cartItems.map((item) => {
            const highlighted = cartFeedback?.actorId === actorId && cartFeedback?.ids.includes(item.id)
            return <div className={`counter-cart-row rounded-xl border border-slate-100 p-2.5 ${highlighted ? "counter-cart-added" : ""}`} key={item.id}>
            <div className="flex items-start gap-2.5"><img alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" loading="lazy" onError={useImageFallback} src={getImageSource(item.imageUrl)} /><div className="min-w-0 flex-1"><strong className="block break-words text-xs leading-5"><span className={`counter-cart-quantity ${highlighted ? "counter-cart-quantity-pop" : ""}`} key={highlighted ? cartFeedback.sequence : "steady"}>{item.quantity}</span> × {item.name}</strong><span className="mt-1 block text-xs font-semibold text-orange-700">{formatCurrency(Number(item.price) * item.quantity)}</span><OptionSummary item={item} /></div></div><div className="mt-2 flex items-center gap-2"><button aria-label={uiText("Decrease {{v0}}", { v0: item.name })} className="h-7 w-7 rounded bg-slate-100 font-bold" disabled={isEditingDisabled} type="button" onClick={() => updateCart(item.id, item.quantity - 1)}>−</button><span className="text-xs">{item.quantity}</span><button aria-label={uiText("Increase {{v0}}", { v0: item.name })} className="h-7 w-7 rounded bg-orange-50 font-bold text-orange-700" disabled={isEditingDisabled || item.quantity >= 50} type="button" onClick={() => updateCart(item.id, item.quantity + 1)}>+</button><button className="ml-auto text-xs text-red-600" disabled={isEditingDisabled} type="button" onClick={() => updateCart(item.id, 0)}>{uiText("Remove")}</button></div>
            <details className="mt-2 rounded-lg bg-slate-50 px-2"><summary className="cursor-pointer py-2 text-xs font-semibold text-slate-600">{uiText('Edit / notes')}{item.notes && <span className="ml-2 font-normal">{item.notes}</span>}</summary><OrderTypeSelector compact dense value={item.orderType} onChange={(type) => changeType(item, type)} disabled={isEditingDisabled} />{item.quantity > 1 && <button className="mt-2 rounded border border-orange-200 p-2 text-xs font-bold text-orange-700" disabled={isEditingDisabled} type="button" onClick={() => changeType(item, item.orderType === "take_away" ? "dine_in" : "take_away", 1)}>{item.orderType === "take_away" ? uiText("Dine in 1 separately") : uiText("Pack 1 separately")}</button>}<input aria-label={uiText("Note for {{v0}}", { v0: item.name })} className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs" disabled={isEditingDisabled} maxLength={500} onChange={(event) => updateNotes(item.id, event.target.value)} placeholder={uiText("Kitchen note (optional)")} value={item.notes} /><div className="flex flex-wrap gap-1 py-1">{quickNotes.map(([note, label]) => <button className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold disabled:opacity-50" disabled={isEditingDisabled || String(item.notes ?? '').split(' · ').includes(note) || [item.notes, note].filter(Boolean).join(' · ').length > 500} key={note} onClick={() => updateNotes(item.id, [item.notes, note].filter(Boolean).join(' · '))} type="button">{uiText(label)}</button>)}</div></details>
          </div> })}{Object.entries(cart).filter(([id, line]) => !menu.some((item) => item.id === (line.menuItemId ?? id))).map(([id, item]) => <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm" key={id}><strong>{item.name}{' '}{uiText("is no longer on the menu.")}</strong><button className="mt-2 block text-red-700 underline" disabled={isEditingDisabled} onClick={() => updateCart(id, 0)} type="button">{uiText("Remove item")}</button></div>)}</div>
          {cartItems.length === 0 && <div className="py-6 text-center"><span aria-hidden="true" className="text-2xl text-slate-300">⌑</span><p className="mt-2 text-xs text-slate-500">{uiText("No dishes selected yet.")}</p></div>}
          {hasInvalidItems && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{uiText("A dish is unavailable or invalid. Remove it, then review the order.")}</p>}
          {submitError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{uiText(submitError)} <button className="mt-2 block font-bold underline" disabled={isLoading} onClick={() => void loadSetup()} type="button">{uiText("Refresh and review")}</button></p>}
  </>


  if (placedOrder?.actorId === actorId && placedOrder) return <div className="mx-auto max-w-xl space-y-6 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain">
    <SectionHeading title={uiText("Order sent to kitchen")} description={orderLocationLabel(placedOrder, uiText)} />
    <div className="surface-card p-6"><OrderTypeBadge orderType={placedOrder.orderType} /><p className="mt-4 text-xl font-bold text-orange-600">{formatCurrency(placedOrder.grandTotal)}</p></div>
    <div className="flex flex-wrap gap-3">{placedOrder.isWalkIn && <Link className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white" to="/cashier" state={{ orderId: placedOrder.id }}>{uiText('Collect payment')}</Link>}<Button variant="outline" onClick={() => { setPlacedOrder(null); void loadSetup() }}>{uiText("Another order")}</Button><Link className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold" to={placedOrder.tableId ? `/cashier?tableId=${encodeURIComponent(placedOrder.tableId)}` : "/cashier"}>{uiText("Back to dashboard")}</Link></div>
  </div>

  return <div className="space-y-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-4 lg:overflow-hidden lg:space-y-0">
    <h1 className="sr-only">{uiText('New order')}</h1>
    {storageWarning && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{uiText('Your browser could not save this order safely. Enable session storage before sending.')}</p>}
    {hasPendingRequest && <section role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><h2 className="font-bold">{uiText('Order confirmation pending')}</h2><p className="mt-1">{uiText('Your previous counter order is awaiting confirmation. Retry it before changing dishes or tables.')}</p>{!setup && <Button className="mt-3" disabled={isSubmitting} onClick={() => void placeOrder({ preventDefault() {} })}>{isSubmitting ? uiText('Sending order...') : uiText('Retry previous order')}</Button>}</section>}
    {draft.recoveryRequired && <section role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>{uiText('Review your saved counter order before continuing.')}</p><p className="mt-1">{uiText('Check recent orders before discarding a damaged draft to avoid a duplicate order.')}</p><div className="mt-3 flex flex-wrap gap-3"><Link to="/cashier" className="font-bold underline">{uiText('Back to dashboard')}</Link><button type="button" className="font-bold underline" onClick={() => setIsDiscarding(true)}>{uiText('Discard damaged draft')}</button></div></section>}
    {tableVisitChanged && <section role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><p>{uiText('This table visit changed. Review the bill and select the table again before sending this draft.')}</p><Button className="mt-2" onClick={() => setSelectedTableId('')} variant="outline">{uiText('Review table selection')}</Button></section>}
    {loadError && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{uiText(loadError)} <button className="ml-2 font-bold underline" onClick={() => void loadSetup()} type="button">{uiText("Retry")}</button></div>}
    {isLoading && !setup ? <StatePanel title={uiText("Loading tables and menu")} description={uiText("Please wait a moment.")} /> : !setup ? null : <form className="grid min-w-0 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_360px]" onSubmit={placeOrder}>
      <section aria-label={uiText("Counter menu")} className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
        <div className="shrink-0 border-b border-slate-100 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">{uiText("Menu")}</h2>
            <div className="relative w-full sm:w-64"><span aria-hidden="true" className="pointer-events-none absolute left-3 top-2.5 text-slate-400">⌕</span><input aria-label={uiText("Search menu")} className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-sm" onChange={(event) => setSearch(event.target.value)} placeholder={uiText("Search dishes or drinks")} type="search" value={search} /></div>
          </div>
          <div aria-label={uiText("Menu categories")} className="mt-3 flex gap-1.5 overflow-x-auto pb-1">{categories.map((name) => <button title={name} aria-pressed={category === name} className={`max-w-56 shrink-0 truncate rounded-lg px-3 py-2 text-xs font-semibold transition ${category === name ? 'bg-orange-600 text-white' : 'bg-slate-50 text-slate-600 hover:bg-orange-50 hover:text-orange-700'}`} key={name} onClick={() => setCategory(name)} type="button">{name}</button>)}</div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3" role="group" aria-label={uiText('New dishes order type')}>
            <span className="mr-1 text-xs font-semibold text-slate-500">{uiText('New dishes')}</span>
            {[['dine_in', 'Dine in'], ['take_away', 'Take away']].map(([type, label]) => <button type="button" key={type} disabled={isEditingDisabled} aria-pressed={defaultOrderType === type} onClick={() => chooseDefaultType(type)} className={`min-h-11 rounded-lg border px-5 py-2 text-sm font-bold transition-colors disabled:opacity-50 ${defaultOrderType === type ? 'border-orange-600 bg-orange-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-orange-300 hover:bg-orange-50'}`}>{uiText(label)}</button>)}
            {hasDifferentItemType && <button type="button" disabled={isEditingDisabled} onClick={applyTypeToAll} className="min-h-11 rounded-lg px-3 py-2 text-xs font-semibold text-orange-700 underline underline-offset-4 disabled:opacity-50">{uiText(defaultOrderType === 'take_away' ? 'Make all take away' : 'Make all dine in')}</button>}
          </div>
          <p className="sr-only" role="status">{uiText(defaultOrderType === 'take_away' ? 'New dishes will be packed. Existing items stay unchanged.' : 'New dishes are dine-in. Existing items stay unchanged.')}</p>
        </div>
        <div aria-label={uiText("Menu dishes")} className="min-h-0 p-3 sm:p-4 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
          {menu.length > 0 && <section className="mb-4 rounded-2xl border border-slate-200 bg-white" aria-label={uiText(draftPanelTitle)}>
            <button type="button" aria-expanded={voiceOpen} aria-controls="counter-voice-draft" className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-sm font-bold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 sm:px-4" onClick={() => {
              if (voiceOpen) { cancelVoice(); setVoiceDiagnostic(null) }
              setVoiceOpen(!voiceOpen)
            }}>{canRecordVoice && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-orange-50 text-orange-700"><svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-3 0h6"/></svg></span>}{uiText(draftPanelTitle)}<svg aria-hidden="true" className={`ml-auto h-4 w-4 shrink-0 text-slate-500 ${voiceOpen ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6"/></svg></button>
            <div id="counter-voice-draft" hidden={!voiceOpen}>{voiceOpen && <div className="space-y-4 border-t border-slate-100 p-3 text-sm sm:p-4">
              <details className="text-xs text-slate-500"><summary className="cursor-pointer">{uiText(canRecordVoice ? 'Voice ordering example' : 'Order draft example')}</summary><p className="mt-1">{uiText(canRecordVoice ? 'Say the dish as you normally would. Example: 哥罗面两个，一个不要葱。' : 'Type an order. Example: 哥罗面两个，一个不要葱。')}</p></details>
              {canRecordVoice ? <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
                <select aria-label={uiText('Voice language')} className="min-h-11 rounded-lg border px-2" disabled={listening} onChange={event => { setVoiceLanguage(event.target.value); setVoiceError(''); setVoiceDiagnostic(null) }} value={selectedVoiceLanguage}>
                  {localVoiceReady && <option value={LOCAL_MIXED_LANGUAGE}>{uiText('Mixed speech · on this Mac')}</option>}
                  {browserVoiceAvailable && <>
                    <option value="zh-CN">{uiText('Mandarin')}</option>
                    <option value={CANTONESE_VOICE_LANGUAGE}>{uiText('Cantonese')}</option>
                    <option value="en-MY">English</option>
                    <option value="ms-MY">Bahasa Melayu</option>
                  </>}
                </select>
                {mixedVoice && <select aria-label={uiText('Local speech model')} className="min-h-11 rounded-lg border px-2" disabled={listening} onChange={event => { setVoiceModel(event.target.value); setVoiceError('') }} value={selectedVoiceModel}>
                  {availableVoiceModels.map(model => <option key={model} value={model}>{voiceModelLabel(model)}</option>)}
                </select>}
                <button type="button" className="min-h-11 rounded-lg bg-orange-600 px-3 font-bold text-white disabled:opacity-50" disabled={isEditingDisabled || voicePhase === 'processing'} onClick={listening ? stopVoice : startVoice}>{uiText(listening ? 'Stop recording' : 'Start recording')}</button>
                <button type="button" className="min-h-11 touch-none select-none rounded-lg border px-3 font-semibold disabled:opacity-50" disabled={isEditingDisabled} onPointerDown={event => {
                  if (!event.isPrimary || event.button !== 0 || recognitionRef.current) return
                  heldVoice.current = true
                  event.currentTarget.setPointerCapture(event.pointerId)
                  startVoice()
                }} onPointerUp={() => {
                  if (heldVoice.current) { heldVoice.current = false; stopVoice() }
                }} onPointerCancel={() => {
                  if (heldVoice.current) { heldVoice.current = false; cancelVoice() }
                }} onLostPointerCapture={() => {
                  if (heldVoice.current) { heldVoice.current = false; cancelVoice() }
                }} onClick={event => { if (event.detail === 0) { if (listening) stopVoice(); else startVoice() } }}>{uiText('Hold to talk')}</button>
                {listening && <button type="button" className="min-h-11 px-3 font-semibold" onClick={() => cancelVoice()}>{uiText('Cancel recording')}</button>}
                {!mixedVoice && <label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" disabled={listening} checked={voiceHints} onChange={event => setVoiceHints(event.target.checked)}/>{uiText('Share menu names as speech hints when supported')}</label>}
                <p className="text-xs text-slate-600">{uiText(mixedVoice ? 'Audio stays on this Mac.' : 'Your browser may send audio to its speech service. Say only order details.')}</p>
              </div> : browserVoiceAllowed && <p>{uiText('Voice input is unavailable in this browser. You can type or use keyboard dictation.')}</p>}
              <div role="status" className={voiceStatus ? 'flex items-center gap-2 rounded-lg bg-orange-50 px-3 py-2 font-semibold text-orange-800' : 'sr-only'}>
                {voicePhase === 'listening' && <span aria-hidden="true" className="counter-voice-dot h-2 w-2 shrink-0 rounded-full bg-orange-500" />}
                {voiceStatus && uiText(voiceStatus)}
                {voicePhase === 'listening' && <span className="tabular-nums" aria-hidden="true">{voiceElapsed}s</span>}
              </div>
              <textarea aria-label={uiText(draftPanelTitle)} className="block w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 focus:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-100" disabled={listening || isEditingDisabled} maxLength={1500} onChange={event => editVoiceText(event.target.value)} rows={3} value={voiceText} />
              {import.meta.env.DEV && mixedVoice && <>
                <label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" checked={voiceDiagnosticEnabled} disabled={listening} onChange={event => { setVoiceDiagnosticEnabled(event.target.checked); setVoiceDiagnostic(null) }} />{uiText('Local recording diagnostics')}</label>
                {voiceDiagnosticEnabled && voiceDiagnostic?.actorId === actorId && voiceDiagnostic && <LocalVoiceDiagnostics capture={voiceDiagnostic.capture} />}
              </>}
              {mixedVoice && voiceText.trim() && <p className="text-xs text-slate-500">{uiText('A new recording replaces this draft only.')}</p>}
              {parsedVoice.tableNumber && <div className="rounded-lg bg-slate-50 px-3 py-2">
                <p>{uiText('Spoken table: {{v0}}', { v0: parsedVoice.tableNumber })}</p>
                {!spokenTable ? <p className="text-red-700">{uiText('Table not found or ambiguous. Fix the transcript or choose a table manually.')}</p>
                  : voiceTableChange && Object.keys(cart).length ? <p className="text-red-700">{uiText('The cart already has items. Check the table before adding this draft.')}</p>
                  : voiceTableChange && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={voiceTableApproved} disabled={isEditingDisabled || listening} onChange={event => setVoiceTableApproved(event.target.checked)}/>{uiText('Use this table for the draft')}</label>}
              </div>}
              {voiceAlternatives?.alternatives.length > 1 && <details><summary className="cursor-pointer text-xs font-semibold">{uiText('Alternative transcripts')}</summary><div className="mt-1 flex flex-wrap gap-2">{voiceAlternatives.alternatives.slice(1).map((phrase, index) => <button type="button" className="min-h-11 rounded-lg border px-2 text-xs" key={index} disabled={listening || isEditingDisabled || [voiceAlternatives.base, phrase].filter(Boolean).join('\n').length > 1500} onClick={() => editVoiceText([voiceAlternatives.base, phrase].filter(Boolean).join('\n'))}>{phrase}</button>)}</div></details>}
              {import.meta.env?.DEV && voiceTiming && <p className="text-xs text-slate-500">{voiceTiming.mixedVoice ? `${voiceModelLabel(voiceTiming.model)} · ${uiText('Transcription time')}` : voiceProvider.name} · {voiceTiming.elapsed} ms{!voiceTiming.mixedVoice && ` · ${uiText(voiceTiming.hintsActive ? 'Menu hints passed to browser' : 'No menu hints sent')}`}</p>}
              {parsedVoice.intent === 'addition' && <p className="text-xs font-semibold">{uiText('Add-on order draft')}</p>}
              {voiceCorrections.length > 0 && <p className="text-xs font-medium text-slate-600" aria-live="polite">
                {uiText('Voice corrections: {{v0}}', { v0: voiceCorrections.join(' · ') })}
              </p>}
              {voiceLines.length > 0 && <ul className="space-y-2" aria-live="polite">{voiceLines.map(line => <li key={line.draftKey} className={`space-y-2 rounded-xl border p-3 ${line.error ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200 bg-white'}`}>
                {line.error ? <span className="text-red-700">{line.raw && <>{line.raw} — </>}{uiText(line.error)}</span> : <>
                  <p className="font-semibold">{line.item.name} · {formatCurrency(line.item.price)} · {uiText(line.orderType === 'take_away' ? 'Take away' : 'Dine in')}</p>
                  {line.assumedQuantity && <p className="text-xs text-orange-700">{uiText('Quantity assumed: 1. Please check.')}</p>}
                  <div className="flex flex-wrap gap-2">
                    <input aria-label={uiText('Draft quantity')} className="min-h-11 w-20 rounded-lg border p-2" type="number" min="1" max="50" step="1" disabled={listening || isEditingDisabled} value={line.quantity} onChange={event => { const quantity = Number(event.target.value); setVoiceEdits(current => ({ ...current, [line.draftKey]: { ...current[line.draftKey], quantity, assumedQuantity: false } })) }}/>
                    <input aria-label={uiText('Draft notes')} className="min-h-11 flex-1 rounded-lg border p-2" disabled={listening || isEditingDisabled} placeholder={uiText('Draft notes')} maxLength={500} value={line.notes} onChange={event => { const notes = event.target.value; setVoiceEdits(current => ({ ...current, [line.draftKey]: { ...current[line.draftKey], notes } })) }}/>
                  </div>
                </>}
                {line.candidates?.length > 0 && <div className="flex flex-wrap gap-2">{line.candidates.map(item => <button type="button" key={item.id} disabled={listening || isEditingDisabled} className="min-h-11 rounded-lg border border-orange-200 px-3 font-semibold text-orange-800" onClick={() => { setVoiceEdits({}); setVoiceChoices(current => ({ ...current, [line.clauseIndex]: item.id })) }}>{line.quantity}× {item.name}</button>)}</div>}
                {line.clauseIndex !== undefined && <details className="text-xs">
                  <summary className="cursor-pointer font-semibold">{uiText('Choose another menu item')}</summary>
                  <select aria-label={uiText('Choose another menu item')} className="mt-1 min-h-11 w-full rounded-lg border p-2" value="" disabled={listening || isEditingDisabled} onChange={event => {
                    const id = event.target.value
                    if (!id) return
                    setVoiceEdits({})
                    setVoiceChoices(current => ({ ...current, [line.clauseIndex]: { kind: 'manual', id } }))
                  }}>
                    <option value="">{uiText('Choose a dish')}</option>
                    {menu.filter(item => item.isAvailable && !item.optionGroups?.length && validPrice(item.price)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  <p className="mt-1 text-slate-600">{uiText('Check the quantity and notes against the original transcript.')}</p>
                </details>}
                <button type="button" disabled={listening || isEditingDisabled} className="min-h-11 px-2 text-xs font-semibold text-red-700" onClick={() => setVoiceEdits(current => ({ ...current, [line.draftKey]: { ...current[line.draftKey], removed: true } }))}>{uiText('Remove draft line')}</button>
              </li>)}</ul>}
              {voiceCanAdd && <p className="font-bold">{uiText('Draft subtotal')}: {formatCurrency(voiceSubtotal)}</p>}
              {voiceError && <p role="alert" className="text-red-700">{uiText(voiceError)}</p>}
              <Button type="button" disabled={isEditingDisabled || listening || !voiceCanAdd || Boolean(mixedVoice && voiceError)} onClick={addVoiceDraft}>{uiText('Add reviewed draft to cart')}</Button>
            </div>}</div>
          </section>}
          {!search.trim() && category === 'All' && menu.length > 0 && <section className="mb-4 space-y-2" aria-label={uiText('Quick picks')}>
            <h3 className="text-sm font-bold">{uiText('Quick picks')}</h3>
            {quickDishes.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{quickDishes.map(item => {
              const needsOptions = Boolean(item.optionGroups?.length)
              const existing = cart[cartLineId(item.id, '', [], defaultOrderType)]
              const disabled = isEditingDisabled || item.isAvailable !== true || !validPrice(item.price) || (existing?.quantity ?? 0) >= 50 || ((needsOptions || !existing) && Object.keys(cart).length >= 30)
              return <button className="min-h-12 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-left text-sm font-semibold text-orange-800 disabled:opacity-50" disabled={disabled} key={item.id} onClick={() => needsOptions ? setOptionItem(item) : addMenuItem(item)} type="button">{item.name}</button>
            })}</div> : <p className="text-xs text-slate-500">{uiText('Tap the star on a dish to pin it here.')}</p>}
          </section>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{filtered.map((item) => {
            const quantity = cartItems.filter((line) => line.menuItemId === item.id).reduce((sum, line) => sum + line.quantity, 0)
            const available = item.isAvailable === true && validPrice(item.price)
            return <article className={`flex min-w-0 flex-col overflow-hidden rounded-xl border bg-white transition ${quantity > 0 ? 'border-orange-300 ring-1 ring-orange-100' : 'border-slate-200/70'}`} key={item.id}>
              <button aria-label={uiText('Pin to quick picks') + ': ' + item.name} aria-pressed={quickDishIds.includes(item.id)} className="min-h-11 self-start px-3 text-xl text-orange-700 disabled:opacity-40" disabled={isEditingDisabled || (!quickDishIds.includes(item.id) && quickDishIds.length >= 12)} onClick={() => toggleQuickDish(item.id)} type="button">{quickDishIds.includes(item.id) ? '★' : '☆'}</button>
              <div className="relative p-1.5"><img alt="" className={`aspect-[4/3] w-full rounded-lg object-cover ${available ? '' : 'opacity-50'}`} loading="lazy" onError={useImageFallback} src={getImageSource(item.imageUrl)} />{quantity > 0 && <span className="absolute right-3 top-3 flex h-6 min-w-6 items-center justify-center rounded-full bg-orange-600 px-1.5 text-xs font-bold text-white">{quantity}</span>}</div>
              <div className="flex flex-1 flex-col px-3 pb-3 pt-1"><p className="mb-1 truncate text-[10px] font-medium text-slate-400" title={uiText(item.categoryName || 'Other')}>{uiText(item.categoryName || 'Other')}</p><h3 className="break-words text-sm font-semibold leading-5 text-slate-900">{item.name}</h3><p className={`mt-2 text-sm font-semibold ${available ? 'text-orange-600' : 'text-red-600'}`}>{validPrice(item.price) ? formatCurrency(item.price) : uiText("Sold out / unavailable")}</p></div>
              <div className="border-t border-slate-100 bg-slate-50/50 px-3 py-3"><MenuAvailabilityControl item={item} disabled={isEditingDisabled || isLoading} onUpdated={handleAvailabilityUpdated} onPendingChange={handleAvailabilityPending} /></div>
              {item.optionGroups?.length ? <Button className="m-2 text-xs" disabled={isEditingDisabled || !available || Object.keys(cart).length >= 30} variant="outline" onClick={() => setOptionItem(item)}>{uiText("Choose options")}</Button> : <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2"><button aria-label={uiText("Remove one {{v0}}", { v0: item.name })} className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-lg font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-40" disabled={isEditingDisabled || quantity === 0} onClick={() => removeMenuItem(item)} type="button">−</button><span className="min-w-5 text-center text-sm font-bold tabular-nums">{quantity}</span><button aria-label={uiText("Add one {{v0}}", { v0: item.name })} className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-600 text-lg font-bold text-white hover:bg-orange-700 disabled:opacity-40" disabled={isEditingDisabled || !available || quantity >= 50 || (quantity === 0 && Object.keys(cart).length >= 30)} onClick={() => addMenuItem(item)} type="button">+</button></div>}
            </article>
          })}</div>{filtered.length === 0 && <p className="py-10 text-center text-sm text-slate-500">{uiText("No matching dishes.")}</p>}
        </div>
      </section>
      <aside aria-label={uiText("Order summary")} className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
        <div className="shrink-0 border-b border-slate-100 px-4 py-2 lg:max-h-[40%] lg:overflow-y-auto lg:overscroll-contain">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <div className="min-w-0"><h2 className="truncate text-sm font-bold">{selectedTable ? orderLocationLabel(selectedTable, uiText) : uiText('Choose a table')}</h2>{!showTableEditor && (customerNickname || draft.ticketReference || draft.ticketSeat) && <p className="truncate text-xs text-slate-500">{[customerNickname, draft.ticketSeat, draft.ticketReference].filter(Boolean).join(' · ')}</p>}</div>
            {selectedTableId && currentTable && !tableVisitChanged && <button type="button" aria-expanded={showTableEditor} aria-controls="counter-table-editor" disabled={isEditingDisabled} onClick={() => setIsTableEditing(current => !current)} className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-orange-700 hover:bg-orange-50 disabled:opacity-50">{uiText(showTableEditor ? 'Close' : 'Edit table')}</button>}
          </div>
          {restored && Object.keys(cart).length > 0 && !hasPendingRequest && <span role="status" className="sr-only" title={uiText('Your unfinished counter order has been restored. Review the table, dishes and latest prices before sending.')}>{uiText('Draft restored')}</span>}
          <div id="counter-table-editor" hidden={!showTableEditor} className="pb-2">
          <label className="block text-xs font-semibold text-slate-600" htmlFor="counter-table">{uiText("Table")}{' '}</label>
          <select id="counter-table" className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" disabled={isEditingDisabled} required value={selectedTableId} onChange={(event) => { setSelectedTableId(event.target.value); setSubmitError('') }}><option value="">{uiText("Choose a table")}</option>{setup.walkInEnabled && <option value="walk-in">{uiText("Walk-in (no table)")}</option>}{selectedTableId && !currentTable && <option value={selectedTableId} disabled>{selectedTableId === 'walk-in' ? uiText('Walk-in (no table)') : `${uiText("Table")} ${draft.tableNumber || '—'}`}</option>}{setup.tables.map((table) => <option key={table.id} value={table.id}>{uiText("Table")}{' '}{table.tableNumber}</option>)}</select>
          {setup.tables.length === 0 && <p className="mt-2 text-xs text-slate-500">{uiText("No enabled tables are available.")}</p>}
          <details className="mt-3 rounded-lg border border-slate-100 bg-slate-50/50 px-3">
            <summary className="cursor-pointer break-words py-2.5 text-xs font-semibold text-slate-600">{uiText('Customer / reference')}<span className="ml-2 font-normal text-slate-400">{customerNickname || draft.ticketReference || draft.ticketSeat || uiText('(optional)')}</span></summary>
          <label className="mt-3 block text-xs font-semibold text-slate-600" htmlFor="counter-name">{uiText("Customer name")}<span className="font-normal text-slate-400">{uiText("(optional)")}</span></label><input id="counter-name" className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" disabled={isEditingDisabled} maxLength={80} onChange={(event) => { setCustomerNickname(event.target.value) }} placeholder={uiText("Guest")} value={customerNickname} />
          {hasSavedTableVisitTools&&<CounterIdentifierFields draft={draft} disabled={isEditingDisabled} onChange={(key,value)=>changeDraft((current)=>({...current,[key]:value}))}/>}
          </details>
          </div>
        </div>
        <div aria-label={uiText("Selected dishes")} className="flex min-h-0 flex-col lg:flex-1">
          <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-2"><h3 className="text-sm font-bold">{uiText("Order items")}<span className="ml-1.5 text-xs font-normal text-slate-400">({cartItems.reduce((sum, item) => sum + item.quantity, 0)})</span></h3><button type="button" aria-haspopup="dialog" onClick={() => setIsOrderExpanded(true)} className="min-h-10 rounded-lg px-2 text-xs font-semibold text-orange-700 hover:bg-orange-50">↗ {uiText('Expand order')}</button></div>
          <div data-counter-order-scroll className="min-h-0 px-4 pb-4 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">{!isOrderExpanded && orderItemsContent}</div>
        </div>
        <div className="shrink-0 border-t border-slate-100 bg-slate-50/50 p-3">
          <dl className="space-y-2 text-xs text-slate-600"><div className="flex justify-between gap-2"><dt>{uiText("Subtotal")}</dt><dd className="tabular-nums">{subtotal === null ? '—' : formatCurrency(subtotal)}</dd></div>{Number(setup.settings?.serviceChargeRate) > 0 && <div className="flex justify-between gap-2"><dt>{uiText("Service charge (")}{setup.settings?.serviceChargeRate ?? 10}%)</dt><dd className="tabular-nums">{serviceCharge === null ? '—' : formatCurrency(serviceCharge)}</dd></div>}{Number(setup.settings?.sstRate) > 0 && <div className="flex justify-between gap-2"><dt>{uiText("SST (")}{setup.settings?.sstRate ?? 6}%)</dt><dd className="tabular-nums">{sst === null ? '—' : formatCurrency(sst)}</dd></div>}<div className="flex justify-between gap-2 border-t border-slate-200/70 pt-3 text-base font-bold text-slate-900"><dt>{uiText("Total")}</dt><dd className="text-orange-600 tabular-nums">{total === null ? '—' : formatCurrency(total)}</dd></div></dl>
          <Button className="mt-3 w-full" disabled={isSubmitting || !actorId || draft.recoveryRequired || availabilityUpdates.size > 0 || (!hasPendingRequest && (isLoading || tableVisitChanged || !selectedTable || cartItems.length === 0 || hasInvalidItems || !Number.isFinite(total)))} type="submit">{isSubmitting ? uiText("Sending order...") : hasPendingRequest ? uiText("Retry previous order") : uiText("Send to kitchen")}</Button>        </div>
      </aside>
    </form>}
    {isOrderExpanded && <PosDialog title={uiText('Order items')} onClose={() => setIsOrderExpanded(false)}><div className="max-h-[calc(100dvh-15rem)] overflow-y-auto overscroll-contain pr-1">{orderItemsContent}</div><div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4"><strong>{uiText('Total')} {total === null ? '—' : formatCurrency(total)}</strong><Button variant="outline" onClick={() => setIsOrderExpanded(false)}>{uiText('Back to order')}</Button></div></PosDialog>}
    {optionItem && !isLocked && <CounterOptionsDialog item={optionItem} onClose={() => setOptionItem(null)} onAdd={addOptionLine} />}
    {isDiscarding && <ConfirmationDialog title={uiText('Discard damaged draft')} description={uiText('Check recent orders before discarding a damaged draft to avoid a duplicate order.')} confirmLabel="Discard damaged draft" onCancel={() => setIsDiscarding(false)} onConfirm={() => { discardDamagedDraft(); setIsDiscarding(false) }} />}
  </div>
}

export default NewOrder
