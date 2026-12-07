import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/**
 * MediaFile schema to store folder and file information
 * Used for avatar, verification IDs, and listing images
 */
@Schema({ _id: false })
export class MediaFile {
    @Prop({ required: true, type: String })
    folderName: string;

    @Prop({ required: true, type: String })
    fileName: string;
}

export const MediaFileSchema = SchemaFactory.createForClass(MediaFile);
