export type Style = 'auto' | 'casual' | 'professional' | 'technical' | 'neutral'

const CASUAL = [
  'slack',
  'discord',
  'messages',
  'imessage',
  'whatsapp',
  'telegram',
  'signal',
  'messenger'
]

const PROFESSIONAL = ['mail', 'outlook', 'thunderbird', 'superhuman', 'spark', 'gmail', 'proton']

const TECHNICAL = [
  'code',
  'vscodium',
  'cursor',
  'zed',
  'terminal',
  'iterm',
  'alacritty',
  'kitty',
  'konsole',
  'warp',
  'ghostty',
  'wezterm',
  'intellij',
  'pycharm',
  'webstorm',
  'goland',
  'clion',
  'rider',
  'sublime',
  'neovim',
  'nvim',
  'vim',
  'emacs',
  'powershell',
  'cmd.exe',
  'windows terminal'
]

function matches(haystack: string, needles: string[]): boolean {
  return needles.some((n) => haystack.includes(n))
}

/**
 * Maps the focused application to a writing style for the cleanup prompt.
 * A user-selected default (anything but 'auto') overrides detection.
 */
export function detectStyle(
  appName: string,
  windowTitle: string,
  defaultStyle: Style
): Exclude<Style, 'auto'> {
  if (defaultStyle !== 'auto') return defaultStyle
  const app = appName.toLowerCase()
  const title = windowTitle.toLowerCase()
  if (matches(app, CASUAL)) return 'casual'
  if (matches(app, TECHNICAL) || matches(title, TECHNICAL)) return 'technical'
  if (matches(app, PROFESSIONAL) || matches(title, ['inbox', 'compose', 'gmail'])) {
    return 'professional'
  }
  return 'neutral'
}
