import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import { UserStatus } from '../common/enums';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

@Injectable()
export class AuthService {
  constructor(private users: UsersService, private jwt: JwtService, private cfg: ConfigService) {}

  async login(email: string, password: string) {
    const user = await this.users.findByEmail(email);
    // Same message for unknown email and wrong password (no account enumeration)
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new UnauthorizedException('Incorrect email or password');
    if (user.status !== UserStatus.ACTIVE) throw new ForbiddenException(`This account is ${user.status.toLowerCase()}. Contact the bank.`);
    return this.issue(user);
  }

  /** Refresh-token rotation: each refresh token works once. Reuse of an old one revokes the session. */
  async refresh(token?: string) {
    if (!token) throw new UnauthorizedException('Session expired');
    let payload: { sub: string };
    try {
      payload = await this.jwt.verifyAsync(token, { secret: this.cfg.getOrThrow('JWT_REFRESH_SECRET') });
    } catch { throw new UnauthorizedException('Session expired'); }

    const user = await this.users.findWithRefresh(payload.sub);
    if (!user || user.status !== UserStatus.ACTIVE || !user.refreshTokenHash) throw new UnauthorizedException('Session expired');
    const a = Buffer.from(sha256(token)), b = Buffer.from(user.refreshTokenHash);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      await this.users.setRefreshHash(user.id, null); // possible token theft: kill the session
      throw new UnauthorizedException('Session expired');
    }
    return this.issue(user);
  }

  async logout(userId: string) { await this.users.setRefreshHash(userId, null); }

  private async issue(user: User) {
    const payload = { sub: user.id, role: user.role };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.cfg.getOrThrow('JWT_ACCESS_SECRET'), expiresIn: this.cfg.get('ACCESS_TTL', '15m'),
    });
    const refreshToken = await this.jwt.signAsync(payload, {
      secret: this.cfg.getOrThrow('JWT_REFRESH_SECRET'), expiresIn: this.cfg.get('REFRESH_TTL', '7d'), jwtid: randomUUID(),
    });
    await this.users.setRefreshHash(user.id, sha256(refreshToken)); // only a hash is stored
    const { id, name, email, role, status } = user;
    return { accessToken, refreshToken, user: { id, name, email, role, status } };
  }
}
