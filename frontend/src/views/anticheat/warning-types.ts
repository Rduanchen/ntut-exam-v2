export const warningTypes = [
  { value: 'APP_ON_QUIT', title: '應用程式異常退出', color: 'error' },
  { value: 'MULTIPLE_IPS', title: '單人多重 IP', color: 'warning' },
  { value: 'MULTIPLE_USERS_ON_IP', title: '單 IP 多人登入', color: 'deep-orange' },
  { value: 'USB_STORAGE_INSERTED', title: 'USB 儲存裝置插入', color: 'error' },
  { value: 'PUBLIC_INTERNET_REACHABLE', title: '可連通外網', color: 'warning' },
  { value: 'NETWORK', title: '裝置連線事件', color: 'warning' }
];

export function normalizeWarningType(type: string): string {
  return type.trim().toUpperCase();
}

export function getWarningType(type: string) {
  const value = normalizeWarningType(type);
  return warningTypes.find((warning) => warning.value === value) ??
    { value, title: `未識別警告（${type}）`, color: 'primary' };
}
