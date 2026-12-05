const adminNavigation = [
  { label: 'Dashboard', to: '/admin/dashboard' },
  { label: 'Cashier', to: '/cashier', group: 'Daily work' },
  { label: 'Kitchen', to: '/admin/kitchen', group: 'Daily work' },
  { label: 'Orders', to: '/admin/orders', group: 'Daily work' },
  { label: 'Tables', to: '/admin/tables', group: 'Daily work' },
  { label: 'Menu', to: '/admin/menu', group: 'Menu & customers' },
  { label: 'Categories', to: '/admin/categories', group: 'Menu & customers' },
  { label: 'Members', to: '/admin/members', group: 'Menu & customers' },
  { label: 'Rewards', to: '/admin/rewards', group: 'Menu & customers' },
  { label: 'Shop settings', to: '/admin/settings', group: 'Settings' },
  { label: 'Order notifications', to: '/cashier/notifications', group: 'Settings' },
  { label: 'Account settings', to: '/admin/account-settings', group: 'Settings' },
  { label: 'Reports', to: '/admin/reports', group: 'Reports & records' },
  { label: 'Refund records', to: '/admin/refunds', group: 'Reports & records' },
  { label: 'Audit log', to: '/admin/audit-log', group: 'Reports & records' },
]
export default adminNavigation
