import type * as Monaco from 'monaco-editor'
import { useAppStore } from '@/store/index'
import { isMacPlatform } from '@/components/terminal-pane/links/terminal-link-open-hints'
import { openLinkedFileInEditor } from '@/components/terminal-pane/links/files/terminal-file-link-editor-open'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { getMonacoLanguageNavigationView } from './monaco-language-navigation-scope'

export const NAVIGATION_BACK_COMMAND = 'orca.editor.navigationBack'
export const NAVIGATION_FORWARD_COMMAND = 'orca.editor.navigationForward'
const MAX_STOPS = 50

type Stop = {
  file: Omit<OpenFile, 'id' | 'isDirty' | 'language' | 'mode'>
  line: number
  column: number
}

function stopAt(file: OpenFile, position: Monaco.Position): Stop {
  const { id: _id, isDirty: _isDirty, language: _language, mode: _mode, ...rest } = file
  return { file: rest, line: position.lineNumber, column: position.column }
}

/** Where each code navigation started, so Back returns to the caller and Forward redoes the jump. */
export class MonacoLanguageNavigationHistory {
  private back: Stop[] = []
  private forward: Stop[] = []

  record(file: OpenFile, editor: Monaco.editor.ICodeEditor): void {
    const position = editor.getPosition()
    if (position) {
      this.back.push(stopAt(file, position))
      if (this.back.length > MAX_STOPS) {
        this.back.shift()
      }
      this.forward = []
    }
  }

  go(direction: 'back' | 'forward', editor: Monaco.editor.ICodeEditor | null): void {
    const from = direction === 'back' ? this.back : this.forward
    const to = direction === 'back' ? this.forward : this.back
    const stop = from.pop()
    if (!stop) {
      return
    }
    const position = editor?.getPosition()
    const view = editor && getMonacoLanguageNavigationView(editor)
    const current =
      view && useAppStore.getState().openFiles.find((file) => file.id === view.fileId())
    if (current && position) {
      to.push(stopAt(current, position))
    }
    openLinkedFileInEditor(stop.file, null, { line: stop.line, column: stop.column }, () => true)
  }
}

export function installMonacoLanguageNavigationHistory(
  monaco: typeof Monaco,
  history: MonacoLanguageNavigationHistory
): () => void {
  const focused = () => monaco.editor.getEditors().find((editor) => editor.hasTextFocus()) ?? null
  // Option+Cmd on macOS; Ctrl+Alt chords collide with display and accessibility shortcuts elsewhere.
  const modifier = isMacPlatform() ? monaco.KeyMod.Alt | monaco.KeyMod.CtrlCmd : monaco.KeyMod.Alt
  const disposables = [
    monaco.editor.addCommand({
      id: NAVIGATION_BACK_COMMAND,
      run: () => history.go('back', focused())
    }),
    monaco.editor.addCommand({
      id: NAVIGATION_FORWARD_COMMAND,
      run: () => history.go('forward', focused())
    }),
    monaco.editor.addKeybindingRules([
      { keybinding: modifier | monaco.KeyCode.LeftArrow, command: NAVIGATION_BACK_COMMAND },
      { keybinding: modifier | monaco.KeyCode.RightArrow, command: NAVIGATION_FORWARD_COMMAND }
    ])
  ]
  return () => {
    for (const disposable of disposables) {
      disposable.dispose()
    }
  }
}
