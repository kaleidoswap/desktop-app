export type DesktopPlatform = 'mac' | 'windows' | 'linux' | 'other'

/** The OS the page is running on, from the user agent. Used only for copy. */
export function desktopPlatform(ua?: string): DesktopPlatform {
  const agent =
    ua ?? (typeof navigator === 'undefined' ? '' : navigator.userAgent)
  if (/Windows/i.test(agent)) return 'windows'
  if (/Mac OS X|Macintosh/i.test(agent)) return 'mac'
  if (/Linux|X11|CrOS/i.test(agent)) return 'linux'
  return 'other'
}

/**
 * The daemon could not store the seed because the OS credential store is missing.
 * Linux without Secret Service reports `org.freedesktop.secrets was not provided`.
 */
export function isKeychainUnavailable(message: string): boolean {
  return /freedesktop\.secrets|secret service|kwallet|gnome-keyring|no keyring|org\.freedesktop|keyring::|credential store|keychain/i.test(
    message
  )
}
