import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { ILike, Repository } from 'typeorm';
import { Role, UserStatus } from '../common/enums';
import { User } from './user.entity';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private repo: Repository<User>) {}

  findById(id: string) { return this.repo.findOne({ where: { id } }); }

  findByEmail(email: string) {
    return this.repo.createQueryBuilder('u').addSelect('u.passwordHash').where('u.email = :email', { email: email.toLowerCase() }).getOne();
  }
  findWithPin(id: string) {
    return this.repo.createQueryBuilder('u').addSelect('u.pinHash').where('u.id = :id', { id }).getOne();
  }
  findWithRefresh(id: string) {
    return this.repo.createQueryBuilder('u').addSelect('u.refreshTokenHash').where('u.id = :id', { id }).getOne();
  }
  setRefreshHash(id: string, hash: string | null) { return this.repo.update(id, { refreshTokenHash: hash }); }

  async create(data: { name: string; email: string; password: string; role: Role; phone?: string; pin?: string }) {
    const email = data.email.toLowerCase();
    if (await this.repo.exist({ where: { email } })) throw new ConflictException('A user with this email already exists');
    const user = this.repo.create({
      name: data.name, email, role: data.role, phone: data.phone,
      passwordHash: await bcrypt.hash(data.password, 12),
      pinHash: data.pin ? await bcrypt.hash(data.pin, 12) : null,
    });
    const saved = await this.repo.save(user);
    return this.repo.findOneByOrFail({ id: saved.id });
  }

  async list(search?: string, role?: Role) {
    const base = role ? { role } : {};
    const where = search
      ? [{ ...base, name: ILike(`%${search}%`) }, { ...base, email: ILike(`%${search}%`) }]
      : base;
    return this.repo.find({ where, order: { createdAt: 'DESC' }, take: 100 });
  }

  async setStatus(id: string, status: UserStatus) {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('User not found');
    await this.repo.update(id, { status, ...(status !== UserStatus.ACTIVE ? { refreshTokenHash: null } : {}) });
    return this.findById(id);
  }

  async setPin(id: string, pin: string) {
    await this.repo.update(id, { pinHash: await bcrypt.hash(pin, 12) });
    return { ok: true };
  }
}
