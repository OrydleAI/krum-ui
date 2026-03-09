'use client';

/**
 * CodeViewer Component
 * Monaco Editor integration for viewing code files from Daytona sandboxes
 * Read-only mode with syntax highlighting for 40+ languages
 */

import React, { useEffect, useState } from 'react';
import Editor, { OnMount } from '@monaco-editor/react';
import { useTheme } from 'next-themes';
import { Loader2, AlertCircle } from 'lucide-react';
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
  const [editorError, setEditorError] = useState<string | null>(null);
  const editorRef = React.useRef<any>(null);
  const monacoRef = React.useRef<typeof Monaco | null>(null);
  
  // Update editor theme when system theme changes
  useEffect(() => {
    setEditorTheme(theme === 'light' ? 'vs-light' : 'vs-dark');
  }, [theme]);
  
  // Reset error when content changes
  useEffect(() => {
    setEditorError(null);
    setIsEditorReady(false);
  }, [content, fileName]);
  
  // @monaco-editor/react disposes the editor instance automatically when the
  // component unmounts (the wrapper handles it). Calling dispose() manually
  // causes Monaco to cancel in-flight async operations (language services,
  // tokenisers) which surface as unhandled "Canceled" promise rejections that
  // React's error overlay treats as crashes. Don't do it.
  
  // Handle editor mount
  const handleEditorDidMount: OnMount = (editor, monaco) => {
    try {
      // Store references for cleanup
      editorRef.current = editor;
      monacoRef.current = monaco;
      
      setIsEditorReady(true);
      setEditorError(null);
      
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
    } catch (error) {
      console.error('Monaco editor mount error:', error);
      setEditorError('Failed to initialize editor');
    }
  };
  
  // Handle editor errors
  const handleEditorError = (error: Error) => {
    // Ignore canceled errors (these happen during navigation/unmounting)
    if (error.message?.includes('Canceled') || error.message?.includes('disposed')) {
      return;
    }
    console.error('Monaco editor error:', error);
    setEditorError(error.message);
  };
  
  // Handle before mount to set up Monaco configuration
  const handleEditorWillMount = (monaco: typeof Monaco) => {
    // Configure Monaco environment - suppress cancellation errors
    monaco.editor.onDidCreateEditor(() => {
      // Editor created successfully
    });
  };
  
  const monacoLanguage = getMonacoLanguage(fileName);
  
  return (
    <div className={`relative w-full h-full ${className}`}>
      {/* Error display */}
      {editorError && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-10">
          <div className="flex flex-col items-center gap-2 p-4 text-center">
            <AlertCircle className="h-8 w-8 text-destructive" />
            <p className="text-sm font-medium text-destructive">Editor Error</p>
            <p className="text-xs text-muted-foreground">{editorError}</p>
          </div>
        </div>
      )}
      
      {/* Loading indicator */}
      {!isEditorReady && !editorError && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-10">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Loading editor...</p>
          </div>
        </div>
      )}
      
      {/* Monaco Editor */}
      {!editorError && (
        <Editor
          height="100%"
          language={monacoLanguage}
          value={content}
          theme={editorTheme}
          beforeMount={handleEditorWillMount}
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
      )}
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
