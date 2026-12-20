import { EditorView, basicSetup } from 'codemirror';
import { keymap } from '@codemirror/view';
import { javascript } from '@codemirror/lang-javascript';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword], color: '#c792ea' },
  { tag: [tags.string, tags.special(tags.string)], color: '#a5e07a' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: '#ffb86b' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#5f6e94', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#7cb8ff' },
  { tag: [tags.propertyName], color: '#9ccfd8' },
  { tag: [tags.definition(tags.variableName)], color: '#e6ecff' },
  { tag: [tags.className, tags.typeName], color: '#ffd166' },
  { tag: [tags.operator, tags.punctuation, tags.bracket], color: '#8a98bd' },
  { tag: [tags.regexp], color: '#ff8fa3' },
]);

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
      syntaxHighlighting(highlight),
      EditorView.theme(
        {
          '&': { height: '100%', background: 'var(--code-bg, #0b1020)', color: '#d5ddf3' },
          '&.cm-focused': { outline: 'none' },
          '.cm-content': { caretColor: '#9aa8ff', minHeight: '100%', tabSize: '2' },
          '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#9aa8ff' },
          '.cm-scroller': {
            fontFamily: "ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, Consolas, monospace",
            fontSize: '12.5px',
            lineHeight: '1.7',
          },
          '.cm-gutters': { background: 'transparent', border: 'none', color: '#3d4a6b' },
          '.cm-activeLine': { background: '#ffffff08' },
          '.cm-activeLineGutter': { background: 'transparent', color: '#8a98bd' },
          '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
            background: '#4f6bff4d !important',
          },
          '.cm-matchingBracket': { background: '#4f6bff33', outline: 'none' },
          '.cm-foldGutter': { padding: '0 2px' },
          '.cm-foldPlaceholder': { background: '#1d2640', border: 'none', color: '#8a98bd' },
          '.cm-panels': { background: '#0f1528', color: '#d5ddf3', borderColor: '#1d2640' },
          '.cm-panels input, .cm-panels button': { color: 'inherit' },
          '.cm-tooltip': { background: '#141b33', border: '1px solid #26304d', color: '#d5ddf3' },
          '.cm-tooltip-autocomplete > ul > li[aria-selected]': { background: '#4f6bff', color: 'white' },
        },
        { dark: true },
      ),
    ],
  });
  return {
    destroy: () => view.destroy(),
    focus: () => view.focus(),
    measure: () => view.requestMeasure(),
    view,
  };
};
