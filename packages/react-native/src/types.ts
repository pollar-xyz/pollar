import { PollarApplicationConfigContent, PollarClientConfig, PollarLoginOptions, pollarPaths } from '@pollar/core';

type ConfigResponse = pollarPaths['/applications/config']['get']['responses'][200]['content']['application/json'];
export type PollarConfig = ConfigResponse['content'];

export type PollarStyles = PollarConfig['styles'];

/** @deprecated Unused by the package: it leaves `@pollar/react-native` in the next minor. */
export interface AuthProviderProps {
  config: PollarClientConfig;
  children: React.ReactNode;
}

/** @deprecated Unused by the package: it leaves `@pollar/react-native` in the next minor. */
export interface AuthContextValue {
  session: PollarApplicationConfigContent | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (options: PollarLoginOptions) => void;
  logout: () => Promise<void>;
}

/** @deprecated Unused by the package: it leaves `@pollar/react-native` in the next minor. */
export interface LoginButtonProps {
  onSuccess?: () => void;
  onError?: (error: Error) => void;
  style?: any;
  children?: React.ReactNode;
}

/** @deprecated Unused by the package: it leaves `@pollar/react-native` in the next minor. */
export interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}
