
import { Readable } from 'node:stream';
import cloudinary from '../../config/cloudinary';

export class CloudinaryService {
  static async uploadImage(
    file: Express.Multer.File,
    folder: string,
  ) {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: `uni-delivery/${folder}`,
          resource_type: 'image',
        },
        (error, result) => {
          if (error) {
            return reject(error);
          }

          if (!result) {
            return reject(new Error('Image upload failed'));
          }

          resolve({
            imageUrl: result.secure_url,
            publicId: result.public_id,
          });
        },
      );

      Readable.from(file.buffer).pipe(uploadStream);
    });
  }
}
