import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const GetUser = createParamDecorator(
  (data: string, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as {
      id?: string;
      email?: string;
      [key: string]: any;
    };

    if (!user) {
      return undefined;
    }

    return data ? user[data] : user;
  },
);
