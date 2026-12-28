const THIS_MACHINE = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/;

/**
 * Whether the host of a URL is the machine itself, where nothing crosses a network: the only case
 * where the configuration accepts a connection in clear.
 *
 * @param host as `URL.hostname` gives it: an IPv6 address is between brackets.
 */
export function isThisMachine(host: string): boolean {
  return THIS_MACHINE.test(host);
}
