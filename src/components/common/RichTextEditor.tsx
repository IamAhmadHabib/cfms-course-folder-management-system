import React, { useEffect, useRef } from 'react';

interface Props {
  value?: string;
  onChange?: (html: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
}

const RichTextEditor: React.FC<Props> = ({ value = '', onChange, readOnly = false, placeholder = '', className = '' }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const isInitialMount = useRef(true);

  // Set initial value only on mount
  useEffect(() => {
    if (ref.current && isInitialMount.current) {
      ref.current.innerHTML = value || '';
      isInitialMount.current = false;
    }
  }, [value]);

  // Handle value changes from parent (but not during typing)
  useEffect(() => {
    if (ref.current && !isInitialMount.current) {
      // Only update if the value is different and the element isn't focused
      if (document.activeElement !== ref.current && ref.current.innerHTML !== value) {
        ref.current.innerHTML = value || '';
      }
    }
  }, [value]);

  const emitChange = () => {
    const h = ref.current?.innerHTML || '';
    onChange && onChange(h);
  };

  const insertNodeAtCaret = (node: Node) => {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) {
      ref.current?.appendChild(node);
      return;
    }
    const range = sel.getRangeAt(0);
    range.deleteContents();
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const clipboard = e.clipboardData;
    if (!clipboard) return;

    const items = clipboard.items;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === 'file') {
        const file = it.getAsFile();
        if (file && file.type.startsWith('image/')) files.push(file);
      }
    }

    if (files.length > 0) {
      e.preventDefault();
      files.forEach(file => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = ev.target?.result as string;
          const img = document.createElement('img');
          img.src = dataUrl;
          img.style.maxWidth = '100%';
          img.style.display = 'block';
          img.style.margin = '8px 0';
          insertNodeAtCaret(img);
          emitChange();
        };
        reader.readAsDataURL(file);
      });
      return;
    }

    setTimeout(() => emitChange(), 0);
  };

  const handleInput = () => {
    emitChange();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Block RTL/LTR keyboard shortcuts
    if (e.ctrlKey && e.shiftKey) {
      e.preventDefault();
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;

      const range = sel.getRangeAt(0);
      const br = document.createElement('br');
      const bullet = document.createTextNode('• ');

      range.deleteContents();
      range.insertNode(br);
      range.collapse(false);
      range.insertNode(bullet);
      range.setStartAfter(bullet);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);

      emitChange();
    }
  };

  const handleBlur = () => {
    emitChange();
  };

  // Check if content is empty for placeholder
  const isEmpty = !value || value === '<br>' || value.trim() === '' || value === '\u200E';

  return (
    <div className={`richtext-editor ${className}`} dir="ltr" style={{ direction: 'ltr' }}>
      <div
        ref={ref}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        onInput={handleInput}
        onBlur={handleBlur}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        className={`min-h-[48px] leading-6 text-base text-left ${readOnly ? 'cursor-default' : ''}`}
        aria-label={placeholder}
        dir="ltr"
        style={{
          outline: 'none',
          direction: 'ltr',
          textAlign: 'left',
          unicodeBidi: 'embed'
        }}
        data-placeholder={placeholder}
      />
      {isEmpty && !readOnly && (
        <div className="pointer-events-none text-gray-400 text-sm mt-1">{placeholder}</div>
      )}
    </div>
  );
};

export default RichTextEditor;
