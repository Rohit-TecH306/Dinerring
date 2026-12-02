import Razorpay from 'razorpay';
import { AppError } from '../utils/app-error.js';
import { config } from './env.js';

let razorpayClient;

export function getRazorpayClient() {
  if (!config.razorpayKeyId || !config.razorpayKeySecret) {
    throw new AppError(
      500,
      'RAZORPAY_NOT_CONFIGURED',
      'Razorpay API credentials are not configured.'
    );
  }

  if (!razorpayClient) {
    razorpayClient = new Razorpay({
      key_id: config.razorpayKeyId,
      key_secret: config.razorpayKeySecret,
    });
  }

  return razorpayClient;
}
