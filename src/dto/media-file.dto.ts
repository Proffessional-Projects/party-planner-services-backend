import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * DTO for MediaFile structure used in avatar, verificationIds, and listing images
 */
export class MediaFileDto {
    @ApiProperty({
        description: 'Folder name where the file is stored',
        example: 'avatars',
    })
    @IsString()
    @IsNotEmpty()
    folderName: string;

    @ApiProperty({
        description: 'Name of the file',
        example: 'user-123-avatar.jpg',
    })
    @IsString()
    @IsNotEmpty()
    fileName: string;
}
