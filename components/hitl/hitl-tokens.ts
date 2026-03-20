export const AGENT_STYLES = {
  pm:        { bg: '#112030', color: '#5090c8', label: 'PM' },
  architect: { bg: '#1a1035', color: '#8060c8', label: 'Arch' },
  diagram:   { bg: '#0e2418', color: '#3a9e6a', label: 'Diag' },
  engineer:  { bg: '#201408', color: '#c4882a', label: 'Eng' },
} as const

export type AgentName = keyof typeof AGENT_STYLES
