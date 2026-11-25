import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

const AccessibilityContext = createContext<any>(null);

const readBoolean = (key) => localStorage.getItem(key) === 'true';

export const AccessibilityProvider = ({ children }) => {
  const [largeText, setLargeText] = useState(() =>
    readBoolean('emotional_chat_large_text')
  );
  const [highContrast, setHighContrast] = useState(() =>
    readBoolean('emotional_chat_high_contrast')
  );
  const [reducedMotion, setReducedMotion] = useState(() =>
    readBoolean('emotional_chat_reduced_motion')
  );

  useEffect(() => {
    document.body.toggleAttribute('data-large-text', largeText);
    document.body.toggleAttribute('data-high-contrast', highContrast);
    document.body.toggleAttribute('data-reduced-motion', reducedMotion);
    localStorage.setItem('emotional_chat_large_text', String(largeText));
    localStorage.setItem(
      'emotional_chat_high_contrast',
      String(highContrast)
    );
    localStorage.setItem(
      'emotional_chat_reduced_motion',
      String(reducedMotion)
    );
  }, [largeText, highContrast, reducedMotion]);

  const value = useMemo(
    () => ({
      largeText,
      highContrast,
      reducedMotion,
      setLargeText,
      setHighContrast,
      setReducedMotion,
      toggleLargeText: () => setLargeText((value) => !value),
      toggleHighContrast: () => setHighContrast((value) => !value),
      toggleReducedMotion: () => setReducedMotion((value) => !value),
    }),
    [largeText, highContrast, reducedMotion]
  );

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
    </AccessibilityContext.Provider>
  );
};

export const useAccessibility = () => {
  const context = useContext(AccessibilityContext);
  if (!context) {
    throw new Error(
      'useAccessibility must be used within AccessibilityProvider'
    );
  }
  return context;
};
