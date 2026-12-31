import type { pollarPaths } from '@pollar/core';

type ConfigResponse = pollarPaths['/applications/config']['get']['responses'][200]['content']['application/json'];
export type PollarConfig = ConfigResponse['content'];

export type PollarStyles = PollarConfig['styles'];
