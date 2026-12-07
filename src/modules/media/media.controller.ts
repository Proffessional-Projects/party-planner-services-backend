import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Body, Controller, Delete, Post, UseGuards } from '@nestjs/common';

import { MediaService } from './media.service';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { RolesGuard } from 'src/guards/roles.guard';
import { USER_ROLES } from 'src/constants/user.constant';
import {
  BulkDeleteMediaDto,
  BulkPresignGetDto,
  BulkPresignUploadDto,
  DeleteMediaDto,
  PresignGetDto,
  PresignUploadDto,
} from './dto/presigned-url.dto';
import { FOLDER_NAME } from 'src/constants/media.constant';
import { Roles } from 'src/decorator/roles.decorator';

@Controller('mediabucket')
@ApiTags('Media Bucket')
export class MediaController {
  constructor(private readonly mediaBucketService: MediaService) {}

  @Post('presign-upload')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Return a presigned PUT URL for a single file so the client can upload directly to S3',
  })
  async presignSingleUpload(@Body() payload: PresignUploadDto) {
    const { fileName, folderName, contentType } = payload;
    return this.mediaBucketService.generateUploadPresignedUrl(
      fileName,
      folderName,
      contentType,
    );
  }

  @Post('presign-upload/bulk')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Return presigned PUT URLs for multiple files so the client can upload directly to S3',
  })
  async presignBulkUpload(@Body() payload: BulkPresignUploadDto) {
    const { fileNames, folderName, contentType } = payload;
    return this.mediaBucketService.generateBulkUploadPresignedUrls(
      fileNames,
      folderName,
      contentType,
    );
  }

  @Post('presign-download')
  // @UseGuards(JwtAuthGuard)
  // @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Return a presigned GET URL so the client can download directly from S3',
  })
  async presignDownload(@Body() payload: PresignGetDto) {
    const { fileName, folderName } = payload;
    return this.mediaBucketService.generateGetPresignedUrl(
      fileName,
      folderName,
    );
  }

  @Post('presign-download/bulk')
  // @UseGuards(JwtAuthGuard)
  // @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Return presigned GET URLs for multiple files so the client can download directly from S3',
  })
  async presignBulkDownload(@Body() payload: BulkPresignGetDto) {
    const { fileNames, folderName } = payload;

    return this.mediaBucketService.generateBulkGetPresignedUrls(
      fileNames,
      folderName,
    );
  }

  @Delete()
  @ApiOperation({
    summary: 'Delete an object from S3 by file name and optional folder',
  })
  async deleteFile(@Body() payload: DeleteMediaDto) {
    const { fileName, folderName } = payload;
    return this.mediaBucketService.deleteByFileName(fileName, folderName);
  }

  @Delete('bulk')
  @ApiOperation({
    summary: 'Delete multiple objects from S3 by file names',
  })
  async deleteBulk(@Body() payload: BulkDeleteMediaDto) {
    const { fileNames, folderName } = payload;
    return this.mediaBucketService.deleteManyByFileNames(fileNames, folderName);
  }

  // Verification IDs (V2 bucket) - vendor and admin only
  @Post('verification-id/presign-upload')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.VENDOR, USER_ROLES.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get presigned PUT URL for verification ID upload (V2 bucket)',
  })
  async verificationIdPresignUpload(@Body() payload: PresignUploadDto) {
    const { fileName, folderName, contentType } = payload;
    const folder = folderName ?? FOLDER_NAME.VERIFICATION_IDS;
    return this.mediaBucketService.generateUploadPresignedUrlV2(
      fileName,
      folder,
      contentType,
    );
  }

  @Post('verification-id/presign-download')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.VENDOR, USER_ROLES.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get presigned GET URL for verification ID download (V2 bucket)',
  })
  async verificationIdPresignDownload(@Body() payload: PresignGetDto) {
    const { fileName, folderName } = payload;
    const folder = folderName ?? FOLDER_NAME.VERIFICATION_IDS;
    return this.mediaBucketService.generateGetPresignedUrlV2(fileName, folder);
  }

  @Delete('verification-id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(USER_ROLES.VENDOR, USER_ROLES.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Delete verification ID file from V2 bucket',
  })
  async verificationIdDelete(@Body() payload: DeleteMediaDto) {
    const { fileName, folderName } = payload;
    const folder = folderName ?? FOLDER_NAME.VERIFICATION_IDS;
    return this.mediaBucketService.deleteByFileNameV2(fileName, folder);
  }
}
