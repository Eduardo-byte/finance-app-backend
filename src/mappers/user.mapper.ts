import { Injectable } from "@nestjs/common";
import { UserDto } from "src/models/user.dto";

@Injectable()
export class UserMapper {
    constructor() { }

    entityToListDto(data: any[]): UserDto[] {
        return data.map((user: any) => ({
            id: user.id,
            createdAt: user.created_at,
            name: user.name,
            email: user.email,
            
        }));
    }

    toDomain(data: any): UserDto {
        return {
            id: data.id,
            createdAt: data.created_at,
            name: data.name,
            email: data.email,
        };
    }
}