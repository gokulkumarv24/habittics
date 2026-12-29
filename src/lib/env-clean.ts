/** Values pasted into a hosting dashboard often bring quotes, spaces or line breaks along. */
export const cleanEnv = (v: string | undefined) => (v ?? "").trim().replace(/^["'`\u201c\u201d]+|["'`\u201c\u201d]+$/g, "").trim();

/** Push services want a contact: a mailto: or https: address. A bare email gets its mailto:. */
export function vapidSubject(subject: string, appUrl: string): string {
  if (/^(mailto:\S+@\S+|https:\/\/\S+)$/.test(subject)) return subject;
  if (/^\S+@\S+\.\S+$/.test(subject)) return `mailto:${subject}`;
  return /^https:\/\/\S+$/.test(appUrl) ? appUrl : "https://habittics.vercel.app";
}
