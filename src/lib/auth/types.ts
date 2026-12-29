export interface CheckCedulaResult {
  exists: boolean;
  requiresPin: boolean;
  error?: string;
}

export interface LoginActionResult {
  error?: string;
}
