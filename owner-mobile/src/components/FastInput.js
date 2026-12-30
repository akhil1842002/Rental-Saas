import { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Platform, TextInput } from 'react-native';

const activeFlushers = new Set();

export function flushAllFastInputs() {
  for (const fn of activeFlushers) {
    try {
      fn();
    } catch {
      // ignore flush errors on unmounting inputs
    }
  }
}

/**
 * Uncontrolled-during-typing TextInput wrapper for React Native 0.76+ New Arch (Fabric).
 * Prevents Fabric/Android IME controlled-value round-trip delays, cursor resets, and
 * backspace stalls while keeping external resets (e.g. pickers/edit/clear) in sync.
 *
 * Note: Intentionally avoids React 18 `startTransition` because React 18.3.1's transition
 * object lacks `_callbacks`, which crashes RN 0.76's ReactFabric renderer.
 */
export const FastTextInput = memo(forwardRef(function FastTextInput(
  {
    value,
    defaultValue,
    onChangeText,
    onFocus,
    onBlur,
    onSubmitEditing,
    debounceMs = 0,
    autoCorrect,
    spellCheck,
    autoCapitalize,
    keyboardType,
    autoComplete = 'off',
    importantForAutofill = 'no',
    textContentType = 'none',
    ...rest
  },
  forwardedRef
) {
  const isNumericKeyboard =
    keyboardType === 'decimal-pad' ||
    keyboardType === 'number-pad' ||
    keyboardType === 'numeric' ||
    keyboardType === 'phone-pad';
  // Workaround for RN 0.76 Android Fabric bug (facebook/react-native#48684):
  // `decimal-pad` and `numeric` cause key-repeat, lag, and Backspace stalls on Android,
  // while `number-pad` renders a clean numeric keypad with decimal support smoothly.
  const resolvedKeyboardType =
    Platform.OS === 'android' &&
    (keyboardType === 'decimal-pad' || keyboardType === 'numeric')
      ? 'number-pad'
      : keyboardType;
  const resolvedAutoCorrect = autoCorrect !== undefined ? autoCorrect : (isNumericKeyboard ? undefined : false);
  const resolvedSpellCheck = spellCheck !== undefined ? spellCheck : (isNumericKeyboard ? undefined : false);
  const resolvedAutoCapitalize = autoCapitalize !== undefined ? autoCapitalize : (isNumericKeyboard ? 'none' : undefined);
  const initialStr =
    value !== undefined && value !== null
      ? String(value)
      : defaultValue !== undefined && defaultValue !== null
        ? String(defaultValue)
        : '';

  const innerRef = useRef(null);
  const lastTextRef = useRef(initialStr);
  const lastEmittedRef = useRef(initialStr);
  const initialDefaultRef = useRef(initialStr);
  const isFocusedRef = useRef(false);
  // Queue of values emitted by user typing/backspacing that have not yet settled back via `value`
  const inFlightEchoesRef = useRef([]);
  const emitTimerRef = useRef(null);
  const onChangeTextRef = useRef(onChangeText);
  const [syncKey, setSyncKey] = useState(0);

  onChangeTextRef.current = onChangeText;

  useImperativeHandle(forwardedRef, () => innerRef.current);

  const flushEmit = () => {
    if (emitTimerRef.current) {
      clearTimeout(emitTimerRef.current);
      emitTimerRef.current = null;
    }
    if (onChangeTextRef.current && lastEmittedRef.current !== lastTextRef.current) {
      const next = lastTextRef.current;
      lastEmittedRef.current = next;
      const q = inFlightEchoesRef.current;
      if (q.length >= 60) q.shift();
      q.push(next);
      onChangeTextRef.current(next);
    }
  };

  const flushRef = useRef(flushEmit);
  flushRef.current = flushEmit;

  useEffect(() => {
    const flusher = () => flushRef.current();
    activeFlushers.add(flusher);
    return () => {
      activeFlushers.delete(flusher);
      if (emitTimerRef.current) {
        clearTimeout(emitTimerRef.current);
        emitTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (value === undefined) return;
    const nextStr = value === null ? '' : String(value);

    // Parent caught up with latest user input.
    if (nextStr === lastTextRef.current) {
      inFlightEchoesRef.current = [];
      lastEmittedRef.current = nextStr;
      return;
    }

    // Ignore lagging echoes from our own rapid typing/backspace (no arbitrary timeout expiry).
    const q = inFlightEchoesRef.current;
    const echoIdx = q.indexOf(nextStr);
    if (isFocusedRef.current && echoIdx !== -1) {
      inFlightEchoesRef.current = q.slice(echoIdx + 1);
      return;
    }

    // Genuine external update (e.g. equipment changed, edit loaded, form cleared, preset clicked).
    if (emitTimerRef.current) {
      clearTimeout(emitTimerRef.current);
      emitTimerRef.current = null;
    }
    inFlightEchoesRef.current = [];
    lastTextRef.current = nextStr;
    lastEmittedRef.current = nextStr;
    initialDefaultRef.current = nextStr;

    if (isFocusedRef.current) {
      if (nextStr === '' && innerRef.current?.clear) {
        innerRef.current.clear();
      } else {
        innerRef.current?.setNativeProps?.({ text: nextStr });
        try {
          innerRef.current?.setSelection?.(nextStr.length, nextStr.length);
        } catch {
          // ignore if host ref lacks setSelection
        }
      }
    } else {
      setSyncKey((k) => k + 1);
    }
  }, [value]);

  const handleChangeText = (text) => {
    const next = text ?? '';
    lastTextRef.current = next;

    if (emitTimerRef.current) {
      clearTimeout(emitTimerRef.current);
      emitTimerRef.current = null;
    }

    if (debounceMs <= 0) {
      if (onChangeTextRef.current && lastEmittedRef.current !== next) {
        lastEmittedRef.current = next;
        const q = inFlightEchoesRef.current;
        if (q.length >= 60) q.shift();
        q.push(next);
        onChangeTextRef.current(next);
      }
      return;
    }

    emitTimerRef.current = setTimeout(() => {
      emitTimerRef.current = null;
      if (onChangeTextRef.current && lastEmittedRef.current !== lastTextRef.current) {
        const valToEmit = lastTextRef.current;
        lastEmittedRef.current = valToEmit;
        const q = inFlightEchoesRef.current;
        if (q.length >= 60) q.shift();
        q.push(valToEmit);
        onChangeTextRef.current(valToEmit);
      }
    }, debounceMs);
  };

  const handleFocus = (e) => {
    isFocusedRef.current = true;
    onFocus?.(e);
  };

  const handleBlur = (e) => {
    isFocusedRef.current = false;
    flushEmit();
    onBlur?.(e);
  };

  const handleSubmitEditing = (e) => {
    flushEmit();
    onSubmitEditing?.(e);
  };

  return (
    <TextInput
      key={syncKey}
      ref={innerRef}
      defaultValue={initialDefaultRef.current}
      onChangeText={handleChangeText}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onSubmitEditing={handleSubmitEditing}
      autoCorrect={resolvedAutoCorrect}
      spellCheck={resolvedSpellCheck}
      autoCapitalize={resolvedAutoCapitalize}
      keyboardType={resolvedKeyboardType}
      autoComplete={autoComplete}
      importantForAutofill={importantForAutofill}
      textContentType={textContentType}
      {...rest}
    />
  );
}));
