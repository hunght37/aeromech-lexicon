export class RepositoryError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'RepositoryError';
    this.status = status;
  }
}

export function isRepositoryError(err: unknown): err is RepositoryError {
  if (err instanceof RepositoryError) return true;
  if (!(err instanceof Error) || err.name !== 'RepositoryError') return false;
  const candidate = err as { status?: unknown };
  return (
    typeof candidate.status === 'number' &&
    Number.isInteger(candidate.status) &&
    candidate.status >= 400 &&
    candidate.status <= 599
  );
}

export class AuthRequiredError extends Error {
  readonly status = 401;

  constructor(message: string = 'Vui lòng đăng nhập để tiếp tục.') {
    super(message);
    this.name = 'AuthRequiredError';
  }
}

export function isAuthRequiredError(err: unknown): err is AuthRequiredError {
  if (err instanceof AuthRequiredError) return true;
  if (!(err instanceof Error) || err.name !== 'AuthRequiredError') return false;
  const candidate = err as { status?: unknown };
  return candidate.status === 401;
}
