import { Column, Entity, JoinColumn, OneToOne } from "typeorm";
import { User } from "./user.entity";
@Entity({ name: "staff" })
export class Staff  {
    @Column({ name: 'user_id',primary:true })
    userId: number

    @JoinColumn({ name: 'user_id' })
    @OneToOne(() => User, { orphanedRowAction: 'delete' })
    user?: User

    @Column({ name: 'start_date' })
    startDate: Date

    /** Numeric levels (1–3) or labels such as Other. */
    @Column({ name: 'ratings', type: 'varchar', length: 40, nullable: true })
    ratings: string | null

    @Column({ name: 'company_name', nullable: true })
    companyName: string | null

}

