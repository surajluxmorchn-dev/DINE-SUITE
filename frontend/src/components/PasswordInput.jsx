import { useEffect, useRef, useState } from 'react';
import './PasswordInput.css';

export default function PasswordInput({ className = '', onChange, ...inputProps }) {
  const [preview, setPreview] = useState(null);
  const timer = useRef(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleChange = (event) => {
    const character = event.nativeEvent?.data;
    window.clearTimeout(timer.current);

    if (typeof character === 'string' && character.length === 1) {
      const input = event.currentTarget;
      const style = window.getComputedStyle(input);
      const index = Math.max((input.selectionStart ?? input.value.length) - 1, 0);
      const context = document.createElement('canvas').getContext('2d');
      if (context) context.font = style.font;
      const prefixWidth = context ? context.measureText('•'.repeat(index)).width : index * 8;
      const letterSpacing = Number.parseFloat(style.letterSpacing) || 0;
      const left = input.offsetLeft
        + (Number.parseFloat(style.borderLeftWidth) || 0)
        + (Number.parseFloat(style.paddingLeft) || 0)
        + prefixWidth
        + letterSpacing * index
        - input.scrollLeft;

      setPreview({
        character,
        index,
        left,
        backgroundColor: style.backgroundColor,
        color: style.color,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        letterSpacing: style.letterSpacing,
        lineHeight: style.lineHeight,
      });
      timer.current = window.setTimeout(() => {
        setPreview(null);
        timer.current = null;
      }, 800);
    } else {
      setPreview(null);
      timer.current = null;
    }

    onChange?.(event);
  };

  return (
    <div className="password-preview-input">
      <input {...inputProps} className={className} type="password" onChange={handleChange} />
      {preview && inputProps.value?.[preview.index] === preview.character && (
        <span
          className="password-character-preview"
          style={{
            left: `${preview.left}px`,
            backgroundColor: preview.backgroundColor,
            color: preview.color,
            fontFamily: preview.fontFamily,
            fontSize: preview.fontSize,
            fontWeight: preview.fontWeight,
            letterSpacing: preview.letterSpacing,
            lineHeight: preview.lineHeight,
          }}
          aria-hidden="true"
        >
          {preview.character}
        </span>
      )}
    </div>
  );
}
