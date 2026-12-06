export function notifyAndroid(fields: Record<string, unknown>) {
  const bridge = (window as Window & {AbyanAccount?: {postMessage: (json: string) => void}}).AbyanAccount;
  bridge?.postMessage(JSON.stringify(fields));
}
