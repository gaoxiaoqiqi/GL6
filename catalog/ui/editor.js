import { EditorView, basicSetup } from 'codemirror';
import { keymap } from '@codemirror/view';
import { javascript } from '@codemirror/lang-javascript';

window.createGL6Editor = (parent, doc, onChange, run) => {
  const view = new EditorView({
    parent,
    doc,
    extensions: [
      keymap.of([
        {
          key: 'Mod-Enter',
          run: () => {
            run();
            return true;
          },
        },
      ]),
      basicSetup,
      javascript(),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': 'JavaScript', spellcheck: 'false' }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) onChange(update.state.doc.toString());
      }),
      EditorView.theme({
        '&': { height: '100%', background: 'white', color: '#213247' },
        '&.cm-focused': { outline: 'none' },
        '.cm-content': { caretColor: '#672bff', minHeight: '100%', tabSize: '2' },
        '.cm-scroller': {
          fontFamily: 'Menlo, Monaco, Consolas, monospace',
          fontSize: '12px',
          lineHeight: '1.63',
        },
        '.cm-gutters': { background: '#fff', borderColor: '#f0f1f7', color: '#8991a0' },
        '.cm-activeLine, .cm-activeLineGutter': { background: '#f1f8ff' },
        '.cm-foldGutter': { padding: '0 2px' },
        '.cm-panels': { background: '#f7f8fc', borderColor: '#e9ebf2' },
      }),
    ],
  });
  return {
    destroy: () => view.destroy(),
    focus: () => view.focus(),
    measure: () => view.requestMeasure(),
    view,
  };
};
