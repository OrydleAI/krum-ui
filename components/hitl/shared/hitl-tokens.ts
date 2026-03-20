export const KRUM_COLORS = {
  bgPanel:   '#1a1a1a',
  bgCard:    '#212121',
  bgInput:   '#2a2a2a',
  bgHover:   '#2e2e2e',
  border:    '#2e2e2e',
  borderSoft:'#252525',
  textPrimary:   '#e8e8e8',
  textSecondary: '#888888',
  textMuted:     '#555555',
  textHint:      '#3a3a3a',
  accent:        '#5b4ff5',
  accentBright:  '#6c5fff',
  green:     '#3a9e6a',
  greenDim:  '#1a2e20',
  red:       '#c94f4f',
  redDim:    '#2a1414',
  amber:     '#c4882a',
  amberDim:  '#2a1e08',
  blue:      '#3a7ab5',
  blueDim:   '#0e1e30',
  purple:    '#7a5ab5',
  purpleDim: '#1a1030',
} as const

export const AGENT_STYLES = {
  pm:        { bg: '#112030', color: '#5090c8', label: 'PM' },
  architect: { bg: '#1a1035', color: '#8060c8', label: 'Arch' },
  diagram:   { bg: '#0e2418', color: '#3a9e6a', label: 'Diag' },
  engineer:  { bg: '#201408', color: '#c4882a', label: 'Eng' },
} as const

export type AgentType = keyof typeof AGENT_STYLES
