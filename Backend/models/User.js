import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String },
  name: { type: String, required: true },
  avatar: { type: String, default: 'https://res.cloudinary.com/durcxd0dn/image/upload/v1764685235/Gemini_Generated_Image_gbor5vgbor5vgbor_2_hxkfgg.png' },
  googleId: { type: String, unique: true, sparse: true },
  passwordChangedAt: { type: Date },
  createdAt: { type: Date, default: Date.now }
});

userSchema.pre('save', async function(next) {
  if (!this.isModified('password') || !this.password) return next();
  
  this.password = await bcrypt.hash(this.password, 10);
  
  if (!this.isNew) {
    // Subtract 1000ms to ensure the token is created *after* this timestamp if they login immediately
    this.passwordChangedAt = Date.now() - 1000; 
  }
  
  next();
});

userSchema.methods.comparePassword = async function(password) {
  if (!this.password) return false;
  return await bcrypt.compare(password, this.password);
};

export default mongoose.model('User', userSchema);
