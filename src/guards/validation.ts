import { ValidationPipe, HttpStatus, ValidationError } from '@nestjs/common';
import { SerializeHttpError } from '../utils/serializer';

export class CustomValidationPipe {
  private validationPipe: ValidationPipe;

  constructor(options) {
    this.validationPipe = new ValidationPipe({
      ...options,
      exceptionFactory: (validationErrors) => {
        const errors = this.flattenValidationErrors(validationErrors);
        return SerializeHttpError(null, HttpStatus.BAD_REQUEST, errors[0]);
      },
    });
  }

  async transform(value, metadata) {
    return await this.validationPipe.transform(value, metadata);
  }

  private flattenValidationErrors(
    validationErrors: ValidationError[],
  ): string[] {
    const result: string[] = [];
    validationErrors.forEach((error) => {
      if (error.constraints) {
        result.push(...Object.values(error.constraints));
      }
      if (error.children && error.children.length) {
        result.push(...this.flattenValidationErrors(error.children));
      }
    });
    return result;
  }
}
