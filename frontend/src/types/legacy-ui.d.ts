import 'react';
import 'styled-components';
import 'axios';

declare module 'react' {
  interface DOMAttributes<T> {
    [key: `$${string}`]: any;
    active?: boolean;
    selected?: boolean;
    isUser?: boolean;
    emotion?: string;
    primary?: boolean;
  }

  interface CSSProperties {
    [key: `--${string}`]: string | number | undefined;
  }
}

declare module 'styled-components' {
  interface ExecutionContext {
    [key: string]: any;
  }
}

declare module 'axios' {
  interface AxiosRequestConfig {
    _retry?: boolean;
    skipAuthRefresh?: boolean;
  }
}

declare global {
  interface Window {
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
  }
}
