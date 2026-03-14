"use client"

import React, { useEffect, useRef, useCallback } from "react"
import { Terminal as XTerm } from "@xterm/xterm"
import { FitAddon } from "@xterm/addon-fit"
import "@xterm/xterm/css/xterm.css"
import { useTerminalWs } from "@/hooks/use-terminal-ws"
import { useTerminalStore } from "@/lib/stores/terminal-store"
import { closeTerminalSession } from "@/lib/actions/terminals"

// Store resource limits from server for display
let sessionResourceLimits: Record<string, string> | null = null

interface TerminalInstanceProps {
  projectId: number
  sessionId: string
}

// Tokyo Night theme
const THEME = {
  background: "#1a1b26",
  foreground: "#a9b1d6",
  cursor: "#c0caf5",
  cursorAccent: "#1a1b26",
  selectionBackground: "#33467c",
  selectionForeground: "#c0caf5",
  black: "#15161e",
  red: "#f7768e",
  green: "#9ece6a",
  yellow: "#e0af68",
  blue: "#7aa2f7",
  magenta: "#bb9af7",
  cyan: "#7dcfff",
  white: "#a9b1d6",
  brightBlack: "#414868",
  brightRed: "#f7768e",
  brightGreen: "#9ece6a",
  brightYellow: "#e0af68",
  brightBlue: "#7aa2f7",
  brightMagenta: "#bb9af7",
  brightCyan: "#7dcfff",
  brightWhite: "#c0caf5",
}

const MAX_HISTORY = 500

/** Shorten path for prompt display: /home/krum/project → ~/project */
function shortPath(cwd: string): string {
  return cwd
    .replace(/^\/home\/krum\b/, "~")
    .replace(/^\/root\b/, "~")
}

/**
 * A single xterm.js terminal instance connected via WebSocket.
 * Provides a VSCode-like shell experience with prompt, history, and key bindings.
 */
export function TerminalInstance({ projectId, sessionId }: TerminalInstanceProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const xtermRef = useRef<XTerm | null>(null)
  const fitAddonRef = useRef<FitAddon | null>(null)

  // Input state
  const inputBufferRef = useRef("")
  const cursorPosRef = useRef(0) // Position within inputBuffer for left/right arrow nav

  // Shell state
  const cwdRef = useRef("/home/krum")
  const promptLenRef = useRef(0) // Length of the rendered prompt text (for cursor math)

  // Command history
  const historyRef = useRef<string[]>([])
  const historyIdxRef = useRef(-1) // -1 = not browsing history
  const savedInputRef = useRef("") // Save current input when browsing history

  // Connection state
  const connectedRef = useRef(false)

  const setExecuting = useTerminalStore((s) => s.setExecuting)
  const updateSession = useTerminalStore((s) => s.updateSession)

  /** Write the shell prompt to xterm */
  const writePrompt = useCallback((term: XTerm, cwd?: string) => {
    const path = shortPath(cwd || cwdRef.current)
    // \x1b[1;34m = bold blue, \x1b[1;32m = bold green, \x1b[0m = reset
    const promptStr = `\x1b[1;32mkrum\x1b[0m:\x1b[1;34m${path}\x1b[0m$ `
    // Calculate visible length (strip ANSI)
    promptLenRef.current = `krum:${path}$ `.length
    term.write(promptStr)
  }, [])

  /** Clear current input line and rewrite it (used during history nav / cursor moves) */
  const rewriteLine = useCallback((term: XTerm) => {
    const buf = inputBufferRef.current
    const promptLen = promptLenRef.current
    // Move cursor to start of input (after prompt), clear to end of line
    term.write(`\x1b[${promptLen + 1}G\x1b[K`)
    term.write(buf)
    // Position cursor correctly
    const pos = cursorPosRef.current
    if (pos < buf.length) {
      term.write(`\x1b[${promptLen + 1 + pos}G`)
    }
  }, [])

  // Callbacks for WS messages
  const handleOutput = useCallback(
    (msg: { data: string; stream: string }) => {
      const term = xtermRef.current
      if (!term) return

      // Write command output
      if (msg.data) {
        const lines = msg.data.replace(/\r?\n/g, "\r\n")
        term.write(lines)
        // Ensure output ends with newline so prompt is on fresh line
        if (!msg.data.endsWith("\n")) {
          term.write("\r\n")
        }
      }

    },
    [],
  )

  const handleExit = useCallback(
    (msg: { exitCode: number; cwd: string; durationMs?: number }) => {
      const term = xtermRef.current
      if (!term) return

      if (msg.cwd) {
        cwdRef.current = msg.cwd
        updateSession(sessionId, { cwd: msg.cwd })
      }

      setExecuting(sessionId, false)
      writePrompt(term, msg.cwd || cwdRef.current)
      inputBufferRef.current = ""
      cursorPosRef.current = 0
    },
    [sessionId, setExecuting, updateSession, writePrompt],
  )

  const handleStatus = useCallback(
    (status: string, data?: string, _shell?: string, resourceLimits?: Record<string, string>) => {
      const term = xtermRef.current
      if (!term) return

      if (status === "connected") {
        connectedRef.current = true
        if (data) {
          cwdRef.current = data
          updateSession(sessionId, { cwd: data })
        }
        if (resourceLimits) {
          sessionResourceLimits = resourceLimits
        }

        // Welcome banner
        term.write("\x1b[1;36m")
        term.write("╔══════════════════════════════════════════════╗\r\n")
        term.write("║          Krum Sandbox Terminal               ║\r\n")
        term.write("║  Connected to your project sandbox           ║\r\n")
        term.write("║  Type 'help' for commands & shortcuts        ║\r\n")
        term.write("╚══════════════════════════════════════════════╝\r\n")
        term.write("\x1b[0m")
        term.write("\x1b[2m  bash shell • env vars persist • cd works\x1b[0m\r\n")

        // Show resource limits if available
        if (resourceLimits) {
          term.write("\r\n\x1b[2m  Resources: ")
          if (resourceLimits.cpu) term.write(`CPU ${resourceLimits.cpu}  `)
          if (resourceLimits.memory) term.write(`Mem ${resourceLimits.memory}  `)
          if (resourceLimits.disk) term.write(`Disk ${resourceLimits.disk}`)
          term.write("\x1b[0m\r\n")
          if (resourceLimits.plan_tier) {
            term.write(`\x1b[2m  Plan: ${resourceLimits.plan_tier}  •  Rate: ${resourceLimits.rate_limit || '60/min'}\x1b[0m\r\n`)
          }
        }

        term.write("\r\n")
        writePrompt(term)
      } else if (status === "closed") {
        connectedRef.current = false
        term.write("\r\n\x1b[1;31m● Session closed\x1b[0m\r\n")
        updateSession(sessionId, { status: "closed" })
      }
    },
    [sessionId, updateSession, writePrompt],
  )

  const handleError = useCallback((message: string) => {
    const term = xtermRef.current
    if (!term) return
    term.write(`\r\n\x1b[1;31mError: ${message}\x1b[0m\r\n`)
    if (connectedRef.current) {
      writePrompt(term)
    }
  }, [writePrompt])

  const handleFilterBlocked = useCallback((message: string, cwd: string) => {
    const term = xtermRef.current
    if (!term) return
    if (cwd) cwdRef.current = cwd
    term.write(`\x1b[1;31m✗ Blocked: ${message}\x1b[0m\r\n`)
    setExecuting(sessionId, false)
    writePrompt(term, cwd || cwdRef.current)
    inputBufferRef.current = ""
    cursorPosRef.current = 0
  }, [sessionId, setExecuting, writePrompt])

  const handleSessionError = useCallback((message: string, retryable: boolean) => {
    const term = xtermRef.current
    if (!term) return
    term.write(`\r\n\x1b[1;31m● Session error: ${message}\x1b[0m\r\n`)
    if (retryable) {
      term.write("\x1b[2m  Retrying...\x1b[0m\r\n")
    } else {
      term.write("\x1b[2m  Session is no longer available.\x1b[0m\r\n")
      connectedRef.current = false
      updateSession(sessionId, { status: "closed" })
    }
    setExecuting(sessionId, false)
    if (connectedRef.current) writePrompt(term)
  }, [sessionId, setExecuting, updateSession, writePrompt])

  const { sendInput, sendResize } = useTerminalWs({
    projectId,
    sessionId,
    onOutput: handleOutput,
    onExit: handleExit,
    onStatus: handleStatus,
    onError: handleError,
    onFilterBlocked: handleFilterBlocked,
    onSessionError: handleSessionError,
  })

  // Initialize xterm
  useEffect(() => {
    if (!containerRef.current) return

    const term = new XTerm({
      cursorBlink: true,
      cursorStyle: "block",
      fontSize: 13,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', 'Consolas', monospace",
      lineHeight: 1.2,
      letterSpacing: 0,
      theme: THEME,
      scrollback: 10000,
      allowProposedApi: true,
      convertEol: false,
    })

    const fitAddon = new FitAddon()
    term.loadAddon(fitAddon)
    term.open(containerRef.current)

    // Initial fit
    requestAnimationFrame(() => {
      fitAddon.fit()
    })

    xtermRef.current = term
    fitAddonRef.current = fitAddon

    // Handle user keyboard input
    term.onData((data) => {
      // Ignore input if not connected or executing
      if (!connectedRef.current) return

      const buf = inputBufferRef.current
      const pos = cursorPosRef.current

      // --- Enter: submit command ---
      if (data === "\r" || data === "\n") {
        term.write("\r\n")
        const command = buf.trim()
        inputBufferRef.current = ""
        cursorPosRef.current = 0
        historyIdxRef.current = -1

        if (!command) {
          // Empty enter — just show new prompt
          writePrompt(term)
          return
        }

        // Add to history (avoid duplicates at top)
        if (historyRef.current[0] !== command) {
          historyRef.current.unshift(command)
          if (historyRef.current.length > MAX_HISTORY) {
            historyRef.current.pop()
          }
        }

        // Handle local-only commands
        if (command === "clear") {
          term.clear()
          term.write("\x1b[H\x1b[2J")
          writePrompt(term)
          return
        }
        if (command === "history") {
          const hist = historyRef.current
          for (let i = Math.min(hist.length, 50) - 1; i >= 0; i--) {
            term.write(`  ${i + 1}  ${hist[i]}\r\n`)
          }
          writePrompt(term)
          return
        }
        if (command === "help") {
          term.write("\x1b[1;36mKrum Sandbox Terminal — Available Commands\x1b[0m\r\n")
          term.write("\r\n")
          term.write("  \x1b[1;33mNavigation:\x1b[0m\r\n")
          term.write("  cd <path>        Change directory (cd .., cd /tmp, cd ~)\r\n")
          term.write("  ls / ll          List files and directories\r\n")
          term.write("  pwd              Print working directory\r\n")
          term.write("  find / locate    Search for files\r\n")
          term.write("\r\n")
          term.write("  \x1b[1;33mFile operations:\x1b[0m\r\n")
          term.write("  cat / less       View file contents\r\n")
          term.write("  cp / mv / rm     Copy, move, remove files\r\n")
          term.write("  mkdir / touch    Create directories and files\r\n")
          term.write("  chmod            Limited permission changes (dangerous modes blocked)\r\n")
          term.write("  grep / sed / awk Text processing\r\n")
          term.write("\r\n")
          term.write("  \x1b[1;33mDevelopment:\x1b[0m\r\n")
          term.write("  git              Version control\r\n")
          term.write("  npm / yarn       Node.js package management\r\n")
          term.write("  python / pip     Python execution and packages\r\n")
          term.write("  node / npx       Run Node.js and packages\r\n")
          term.write("  curl / wget      HTTP requests\r\n")
          term.write("\r\n")
          term.write("  \x1b[1;33mEnvironment:\x1b[0m\r\n")
          term.write("  export VAR=val   Set environment variable (persists across commands)\r\n")
          term.write("  echo $VAR        Read environment variable\r\n")
          term.write("  env              List all environment variables\r\n")
          term.write("\r\n")
          term.write("  \x1b[1;33mBuilt-in:\x1b[0m\r\n")
          term.write("  clear            Clear the terminal screen\r\n")
          term.write("  history          Show recent command history\r\n")
          term.write("  help             Show this help message\r\n")
          term.write("  exit             Close this terminal session\r\n")
          term.write("\r\n")
          term.write("  \x1b[1;33mKeyboard shortcuts:\x1b[0m\r\n")
          term.write("  Ctrl+C           Cancel current input\r\n")
          term.write("  Ctrl+L           Clear screen\r\n")
          term.write("  Ctrl+A / Home    Move cursor to start of line\r\n")
          term.write("  Ctrl+E / End     Move cursor to end of line\r\n")
          term.write("  Ctrl+U           Clear line before cursor\r\n")
          term.write("  Ctrl+K           Clear line after cursor\r\n")
          term.write("  Ctrl+W           Delete word before cursor\r\n")
          term.write("  Up/Down          Browse command history\r\n")
          term.write("  Left/Right       Move cursor within line\r\n")
          term.write("  Tab              Path/file completion\r\n")
          term.write("\r\n")
          term.write("  \x1b[2mNote: Runs in a sandboxed bash shell. Pipes, redirects,\r\n")
          term.write("  and compound commands (&&, ||, ;) are fully supported.\x1b[0m\r\n")
          term.write("\r\n")
          writePrompt(term)
          return
        }
        if (command === "exit" || command === "logout") {
          term.write("\x1b[1;33mClosing terminal session...\x1b[0m\r\n")
          connectedRef.current = false
          // Close session on backend and remove tab
          closeTerminalSession(projectId, sessionId).catch(() => {})
          useTerminalStore.getState().removeTab(sessionId)
          return
        }

        // Send to backend
        setExecuting(sessionId, true)
        sendInput(command)
        return
      }

      // --- Backspace ---
      if (data === "\x7f" || data === "\b") {
        if (pos > 0) {
          inputBufferRef.current = buf.slice(0, pos - 1) + buf.slice(pos)
          cursorPosRef.current = pos - 1
          rewriteLine(term)
        }
        return
      }

      // --- Ctrl+C: cancel current input ---
      if (data === "\x03") {
        // Write ^C at the end of the current line (after any existing input)
        term.write("\x1b[0m^C\r\n")
        inputBufferRef.current = ""
        cursorPosRef.current = 0
        historyIdxRef.current = -1
        writePrompt(term)
        return
      }

      // --- Ctrl+L: clear screen ---
      if (data === "\x0c") {
        term.clear()
        term.write("\x1b[H\x1b[2J")
        writePrompt(term)
        term.write(buf)
        if (pos < buf.length) {
          term.write(`\x1b[${promptLenRef.current + 1 + pos}G`)
        }
        return
      }

      // --- Ctrl+A: move cursor to start ---
      if (data === "\x01") {
        cursorPosRef.current = 0
        term.write(`\x1b[${promptLenRef.current + 1}G`)
        return
      }

      // --- Ctrl+E: move cursor to end ---
      if (data === "\x05") {
        cursorPosRef.current = buf.length
        term.write(`\x1b[${promptLenRef.current + 1 + buf.length}G`)
        return
      }

      // --- Ctrl+U: clear line before cursor ---
      if (data === "\x15") {
        inputBufferRef.current = buf.slice(pos)
        cursorPosRef.current = 0
        rewriteLine(term)
        return
      }

      // --- Ctrl+K: clear line after cursor ---
      if (data === "\x0b") {
        inputBufferRef.current = buf.slice(0, pos)
        rewriteLine(term)
        return
      }

      // --- Ctrl+W: delete word before cursor ---
      if (data === "\x17") {
        const before = buf.slice(0, pos)
        const trimmed = before.replace(/\s+$/, "")
        const lastSpace = trimmed.lastIndexOf(" ")
        const newBefore = lastSpace >= 0 ? buf.slice(0, lastSpace + 1) : ""
        inputBufferRef.current = newBefore + buf.slice(pos)
        cursorPosRef.current = newBefore.length
        rewriteLine(term)
        return
      }

      // --- Delete key (ESC[3~) ---
      if (data === "\x1b[3~") {
        if (pos < buf.length) {
          inputBufferRef.current = buf.slice(0, pos) + buf.slice(pos + 1)
          rewriteLine(term)
        }
        return
      }

      // --- Arrow keys ---
      if (data === "\x1b[A") {
        // Up arrow — browse history
        const history = historyRef.current
        if (history.length === 0) return
        if (historyIdxRef.current === -1) {
          savedInputRef.current = buf
        }
        if (historyIdxRef.current < history.length - 1) {
          historyIdxRef.current++
          inputBufferRef.current = history[historyIdxRef.current]
          cursorPosRef.current = inputBufferRef.current.length
          rewriteLine(term)
        }
        return
      }

      if (data === "\x1b[B") {
        // Down arrow — forward through history
        if (historyIdxRef.current > 0) {
          historyIdxRef.current--
          inputBufferRef.current = historyRef.current[historyIdxRef.current]
          cursorPosRef.current = inputBufferRef.current.length
          rewriteLine(term)
        } else if (historyIdxRef.current === 0) {
          historyIdxRef.current = -1
          inputBufferRef.current = savedInputRef.current
          cursorPosRef.current = inputBufferRef.current.length
          rewriteLine(term)
        }
        return
      }

      if (data === "\x1b[D") {
        // Left arrow
        if (pos > 0) {
          cursorPosRef.current = pos - 1
          term.write("\x1b[D")
        }
        return
      }

      if (data === "\x1b[C") {
        // Right arrow
        if (pos < buf.length) {
          cursorPosRef.current = pos + 1
          term.write("\x1b[C")
        }
        return
      }

      // --- Home key ---
      if (data === "\x1b[H" || data === "\x1b[1~") {
        cursorPosRef.current = 0
        term.write(`\x1b[${promptLenRef.current + 1}G`)
        return
      }

      // --- End key ---
      if (data === "\x1b[F" || data === "\x1b[4~") {
        cursorPosRef.current = buf.length
        term.write(`\x1b[${promptLenRef.current + 1 + buf.length}G`)
        return
      }

      // --- Tab: basic path completion via backend ---
      if (data === "\t") {
        // Tab completion — send partial word to backend
        const words = buf.slice(0, pos).split(/\s+/)
        const partial = words[words.length - 1] || ""
        if (partial) {
          // Construct a compgen-like command for completion
          const compDir = partial.includes("/")
            ? partial.substring(0, partial.lastIndexOf("/") + 1)
            : ""
          const compCmd = `compgen -f -- '${partial.replace(/'/g, "'\\''")}' 2>/dev/null | head -20`
          // Send as a special completion request
          const ws = useTerminalStore.getState().tabs[sessionId]?.ws
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "input", data: compCmd }))
            // Mark that the next output is a completion response
            // (We handle this by checking if completion mode is active)
          }
        }
        return
      }

      // --- Printable characters (insert at cursor position) ---
      if (data >= " ") {
        inputBufferRef.current = buf.slice(0, pos) + data + buf.slice(pos)
        cursorPosRef.current = pos + data.length
        // If inserting at end, just write the char
        if (pos === buf.length) {
          term.write(data)
        } else {
          rewriteLine(term)
        }
        return
      }
    })

    // Resize observer
    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(() => {
        fitAddon.fit()
        sendResize(term.cols, term.rows)
      })
    })
    resizeObserver.observe(containerRef.current)

    return () => {
      resizeObserver.disconnect()
      term.dispose()
      xtermRef.current = null
      fitAddonRef.current = null
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      style={{ minHeight: 100 }}
    />
  )
}
