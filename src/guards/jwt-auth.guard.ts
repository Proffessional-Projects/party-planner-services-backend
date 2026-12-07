import { Model } from 'mongoose';
import * as jwt from 'jsonwebtoken';
import {
  Injectable,
  ExecutionContext,
  CanActivate,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { NOT_ALLOWED_USERS } from 'src/constants/user.constant';
import { User, UserDocument } from 'src/modules/user/user.schema';
import { AUTH_ERRORS } from 'src/constants/api-response/auth.response';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authorizationHeader = request.headers.authorization;

    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException(AUTH_ERRORS.UNAUTHORIZED);
    }

    const token = authorizationHeader.substring(7);
    
    if (!token) {
      throw new UnauthorizedException(AUTH_ERRORS.UNAUTHORIZED);
    }

    const tokenPayload = jwt.decode(token) as jwt.JwtPayload;

    if (!tokenPayload || !tokenPayload.sub) {
      throw new UnauthorizedException(AUTH_ERRORS.UNAUTHORIZED);
    }

    const timestamp = Math.floor(Date.now() / 1000);

    if (!tokenPayload.exp || timestamp > tokenPayload.exp) {
      throw new UnauthorizedException(AUTH_ERRORS.UNAUTHORIZED);
    }

    const user = await this.userModel.findById(tokenPayload.sub);

    if (!user) {
      throw new UnauthorizedException(AUTH_ERRORS.UNAUTHORIZED);
    }

    if (NOT_ALLOWED_USERS.includes(user.status)) {
      throw new UnauthorizedException(AUTH_ERRORS.UNAUTHORIZED);
    }

    // Set user on request for decorator access
    request['user'] = { id: tokenPayload.sub, email: tokenPayload.email };
    request['organizationId'] = request.headers['x-organization-id'];

    return true;
  }
}
