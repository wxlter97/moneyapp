import { forwardRef, useState } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';

import { useKeyboardDone } from './KeyboardDone';

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
}

export const TextField = forwardRef<TextInput, TextFieldProps>(
  ({ label, error, onFocus, onBlur, ...rest }, ref) => {
    const [focused, setFocused] = useState(false);
    const { inputAccessoryViewID, doneBar } = useKeyboardDone(rest.keyboardType);

    return (
      <View className="gap-1.5">
        <Text className="text-text-muted text-sm">{label}</Text>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          inputAccessoryViewID={inputAccessoryViewID}
          placeholderTextColor="#6B7480"
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          className={`rounded-xl border bg-surface px-3 text-text ${
            rest.multiline ? 'min-h-32 py-3' : 'h-12'
          } ${error ? 'border-expense' : focused ? 'border-primary' : 'border-border'}`}
          {...rest}
        />
        {doneBar}
        {error ? <Text className="text-expense text-xs">{error}</Text> : null}
      </View>
    );
  },
);

TextField.displayName = 'TextField';
