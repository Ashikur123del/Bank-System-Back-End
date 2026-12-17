import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Role, UserStatus } from '../common/enums';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() name: string;
  @Column({ unique: true }) email: string;
  @Column({ type: 'enum', enum: Role, default: Role.CUSTOMER }) role: Role;
  @Column({ type: 'enum', enum: UserStatus, default: UserStatus.ACTIVE }) status: UserStatus;
  @Column({ nullable: true }) phone?: string;
  @Column({ select: false }) passwordHash: string;
  @Column({ type: 'varchar', nullable: true, select: false }) pinHash: string | null;
  @Column({ type: 'varchar', nullable: true, select: false }) refreshTokenHash: string | null;
  @CreateDateColumn() createdAt: Date;
}
