export class ErrorDominio extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErrorDominio";
  }
}

export class ErrorRetiroBloqueado extends ErrorDominio {
  constructor(message: string) {
    super(message);
    this.name = "ErrorRetiroBloqueado";
  }
}
