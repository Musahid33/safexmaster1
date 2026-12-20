export type ExpiryRecord = {
  id: string; name: string; category: string; holder: string; location_id: string | null;
  issue_date: string | null; expiry_date: string; alert_enabled: boolean; alert_days: number[];
  recipients: string; email_enabled: boolean; whatsapp_enabled: boolean;
};
export type ExpiryStatus = 'Valid' | 'Due soon' | 'Critical' | 'Expired';
/** Compare calendar dates, not elapsed hours, in the company's India timezone. */
export function expiryDays(date: string, today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}
export function expiryStatus(days: number): ExpiryStatus {
  return days < 0 ? 'Expired' : days <= 7 ? 'Critical' : days <= 30 ? 'Due soon' : 'Valid';
}
