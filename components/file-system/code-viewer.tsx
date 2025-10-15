'use client';

/**
 * CodeViewer Component
 * Monaco Editor integration for viewing code files from Daytona sandboxes
 * Read-only mode with syntax highlighting for 40+ languages
 */

import React, { useEffect, useState } from 'react';
import Editor, { OnMount } from '@monaco-editor/react';
import { useTheme } from 'next-themes';
import { Loader2 } from 'lucide-react';
import type * as Monaco from 'monaco-editor';

interface CodeViewerProps {
  content: string;
  language: string;
  fileName?: string;
  className?: string;
  showLineNumbers?: boolean;
  wordWrap?: 'off' | 'on' | 'wordWrapColumn' | 'bounded';
  fontSize?: number;
  minimap?: boolean;
}

/**
 * Get Monaco language from file extension
 * Supports 40+ languages with intelligent fallback
 */
export function getMonacoLanguage(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  
  const languageMap: Record<string, string> = {
    // JavaScript/TypeScript
    'js': 'javascript',
    'jsx': 'javascript',
    'ts': 'typescript',
    'tsx': 'typescript',
    'mjs': 'javascript',
    'cjs': 'javascript',
    
    // Web
    'html': 'html',
    'htm': 'html',
    'xml': 'xml',
    'svg': 'xml',
    'css': 'css',
    'scss': 'scss',
    'sass': 'scss',
    'less': 'less',
    
    // Python
    'py': 'python',
    'pyw': 'python',
    'pyi': 'python',
    
    // Data formats
    'json': 'json',
    'yaml': 'yaml',
    'yml': 'yaml',
    'toml': 'ini',
    'ini': 'ini',
    'cfg': 'ini',
    'conf': 'ini',
    
    // Markup
    'md': 'markdown',
    'markdown': 'markdown',
    'rst': 'restructuredtext',
    
    // Shell
    'sh': 'shell',
    'bash': 'shell',
    'zsh': 'shell',
    'fish': 'shell',
    
    // Databases
    'sql': 'sql',
    'mysql': 'mysql',
    'pgsql': 'pgsql',
    
    // Config files
    'dockerfile': 'dockerfile',
    'dockerignore': 'dockerfile',
    'gitignore': 'plaintext',
    'env': 'plaintext',
    
    // Languages
    'java': 'java',
    'c': 'c',
    'cpp': 'cpp',
    'h': 'c',
    'hpp': 'cpp',
    'cs': 'csharp',
    'go': 'go',
    'rs': 'rust',
    'rb': 'ruby',
    'php': 'php',
    'swift': 'swift',
    'kt': 'kotlin',
    'scala': 'scala',
    'r': 'r',
    'lua': 'lua',
    'perl': 'perl',
    'pl': 'perl',
    
    // Other
    'graphql': 'graphql',
    'proto': 'protobuf',
    'txt': 'plaintext',
    'log': 'plaintext',
    'lock': 'plaintext',
  };
  
  // Special case: check filename patterns
  if (fileName === 'Dockerfile' || fileName.startsWith('Dockerfile.')) {
    return 'dockerfile';
  }
  
  if (fileName === 'Makefile' || fileName === 'makefile') {
    return 'makefile';
  }
  
  return languageMap[ext] || 'plaintext';
}

/**
 * CodeViewer Component
 * Displays code with Monaco Editor (read-only)
 */
export const CodeViewer = React.memo<CodeViewerProps>(({
  content,
  language,
  fileName = 'untitled',
  className = '',
  showLineNumbers = true,
  wordWrap = 'on',
  fontSize = 14,
  minimap = true,
}) => {
  const { theme } = useTheme();
  const [isEditorReady, setIsEditorReady] = useState(false);
  const [editorTheme, setEditorTheme] = useState('vs-dark');
  
  // Update editor theme when system theme changes
  useEffect(() => {
    setEditorTheme(theme === 'light' ? 'vs-light' : 'vs-dark');
  }, [theme]);
  
  // Handle editor mount
  const handleEditorDidMount: OnMount = (editor, monaco) => {
    setIsEditorReady(true);
    
    // Configure editor options
    editor.updateOptions({
      readOnly: true,
      domReadOnly: true,
      contextmenu: true, // Enable right-click context menu
      quickSuggestions: false, // Disable suggestions in read-only mode
      parameterHints: { enabled: false },
      suggestOnTriggerCharacters: false,
      acceptSuggestionOnCommitCharacter: false,
      tabCompletion: 'off',
      wordBasedSuggestions: 'off',
      selectionHighlight: true,
      occurrencesHighlight: 'singleFile',
      renderLineHighlight: 'all',
      scrollBeyondLastLine: false,
      folding: true,
      foldingHighlight: true,
      showFoldingControls: 'mouseover',
      matchBrackets: 'always',
      autoClosingBrackets: 'never',
      autoClosingQuotes: 'never',
    });
    
    // Add custom keybindings for read-only mode
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyF, () => {
      editor.trigger('keyboard', 'actions.find', {});
    });
    
    // Focus editor after mount
    editor.focus();
  };
  
  const monacoLanguage = getMonacoLanguage(fileName);
  
  return (
    <div className={`relative w-full h-full ${className}`}>
      {/* Loading indicator */}
      {!isEditorReady && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-10">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Loading editor...</p>
          </div>
        </div>
      )}
      
      {/* Monaco Editor */}
      <Editor
        height="100%"
        language={monacoLanguage}
        value={content}
        theme={editorTheme}
        onMount={handleEditorDidMount}
        loading={null} // Custom loading component above
        options={{
          readOnly: true,
          minimap: {
            enabled: minimap,
          },
          fontSize,
          fontFamily: "'Fira Code', 'Courier New', monospace",
          fontLigatures: true,
          lineNumbers: showLineNumbers ? 'on' : 'off',
          wordWrap,
          scrollbar: {
            vertical: 'auto',
            horizontal: 'auto',
            useShadows: true,
            verticalScrollbarSize: 10,
            horizontalScrollbarSize: 10,
          },
          overviewRulerLanes: 0,
          hideCursorInOverviewRuler: true,
          overviewRulerBorder: false,
          automaticLayout: true,
        }}
      />
    </div>
  );
});

CodeViewer.displayName = 'CodeViewer';

/**
 * Detect if file content is binary
 * Used to prevent Monaco from trying to render binary files
 */
export function isBinaryContent(content: string): boolean {
  // Check for null bytes (common in binary files)
  if (content.includes('\0')) {
    return true;
  }
  
  // Check for high ratio of non-printable characters
  const nonPrintable = content.split('').filter(char => {
    const code = char.charCodeAt(0);
    return code < 32 && code !== 9 && code !== 10 && code !== 13;
  }).length;
  
  const ratio = nonPrintable / content.length;
  return ratio > 0.3; // More than 30% non-printable = likely binary
}

/**
 * Get appropriate viewer for file type
 * Returns 'monaco' for code, 'markdown' for markdown, 'binary' for binary files
 */
export function getFileViewerType(fileName: string, content: string): 'monaco' | 'markdown' | 'binary' {
  // Check for binary content first
  if (isBinaryContent(content)) {
    return 'binary';
  }
  
  // Check for markdown files
  const ext = fileName.split('.').pop()?.toLowerCase();
  if (ext === 'md' || ext === 'markdown') {
    return 'markdown';
  }
  
  // Everything else goes to Monaco
  return 'monaco';
}
