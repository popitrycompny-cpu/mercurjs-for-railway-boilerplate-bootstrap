
import { defineConfig, loadEnv } from '@medusajs/framework/utils'
import { resolveStorageConfig } from './src/config/storage'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())
const storage = resolveStorageConfig()
const isProduction = process.env.NODE_ENV === 'production'

if (isProduction) {
  const databaseUrl = process.env.DATABASE_URL || ''
  let databaseHost = ''
  try { databaseHost = new URL(databaseUrl).hostname.toLowerCase() } catch { throw new Error('DATABASE_URL must be a valid Supabase PostgreSQL URL in production.') }
  if (!databaseHost.endsWith('.supabase.co') && !databaseHost.endsWith('.pooler.supabase.com')) {
    throw new Error('Production DATABASE_URL must point to the canonical Supabase PostgreSQL project.')
  }
  for (const key of ['STORE_CORS', 'ADMIN_CORS', 'AUTH_CORS', 'VENDOR_CORS', 'JWT_SECRET', 'COOKIE_SECRET', 'POPITRY_INTEGRATION_ENCRYPTION_KEY', 'BACKEND_URL', 'POPITRY_STORE_URL']) {
    if (!process.env[key]?.trim()) throw new Error('Missing required production environment variable: ' + key)
  }
  if ((process.env.JWT_SECRET || '').length < 32 || (process.env.COOKIE_SECRET || '').length < 32) {
    throw new Error('JWT_SECRET and COOKIE_SECRET must each contain at least 32 characters in production.')
  }
  if (Buffer.from(process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY || '', 'base64').length !== 32) {
    throw new Error('POPITRY_INTEGRATION_ENCRYPTION_KEY must be base64-encoded 32-byte key material.')
  }
  for (const key of ['BACKEND_URL', 'POPITRY_STORE_URL']) {
    if (!process.env[key]?.startsWith('https://')) throw new Error(key + ' must be a public HTTPS URL in production.')
  }
  if (storage.kind !== 's3' || !process.env.S3_ENDPOINT?.includes('.storage.supabase.co/storage/v1/s3') || process.env.S3_REGION !== 'eu-central-1' || process.env.S3_BUCKET !== 'product-media') {
    throw new Error('Production file storage must use the Popitry Supabase Storage S3 endpoint, eu-central-1 region, and product-media bucket.')
  }
}
const stripeSecretKey = process.env.STRIPE_SECRET_API_KEY?.trim()
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim()
const stripePaymentsEnabled = Boolean(stripeSecretKey && stripeWebhookSecret)


module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    ...(process.env.NODE_ENV === 'production' ? {
      databaseDriverOptions: {
        connection: {
          ssl: process.env.DATABASE_SSL === 'false'
            ? false
            : { rejectUnauthorized: false }
        }
      }
    } : {}),
    ...(process.env.REDIS_URL ? { redisUrl: process.env.REDIS_URL } : {}),
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      // @ts-expect-error: vendorCors is not a valid config
      vendorCors: process.env.VENDOR_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET || 'supersecret',
      cookieSecret: process.env.COOKIE_SECRET || 'supersecret'
    }
  },
  admin: {
    disable: true,
  },
  plugins: [
    {
      resolve: '@mercurjs/b2c-core',
      options: {}
    },
    ...(stripeSecretKey ? [{
      resolve: '@mercurjs/commission',
      options: {}
    }] : []),
    ...(process.env.ALGOLIA_API_KEY && process.env.ALGOLIA_APP_ID ? [{
      resolve: '@mercurjs/algolia',
      options: {
        apiKey: process.env.ALGOLIA_API_KEY,
        appId: process.env.ALGOLIA_APP_ID
      }
    }] : []),
    {
      resolve: '@mercurjs/reviews',
      options: {}
    },
    {
      resolve: '@mercurjs/requests',
      options: {}
    },
    {
      resolve: '@mercurjs/resend',
      options: {}
    }
  ],
  modules: [
    {
      resolve: '@medusajs/medusa/file',
      options: {
        providers: [
          ...(storage.kind === 's3' ? [{
            resolve: '@medusajs/medusa/file-s3',
            id: 's3',
            options: storage.options
          }] : [{
            resolve: '@medusajs/medusa/file-local',
            id: 'local',
            options: {
              upload_dir: 'static',
              backend_url: `${process.env.BACKEND_URL || 'http://localhost:9000'}/static`
            }
          }])
        ]
      }
    },
    ...(process.env.REDIS_URL ? [
      {
        resolve: '@medusajs/medusa/event-bus-redis',
        options: {
          redisUrl: process.env.REDIS_URL
        }
      },
      {
        resolve: '@medusajs/medusa/workflow-engine-redis',
        options: {
          redis: {
            url: process.env.REDIS_URL
          }
        }
      }
    ] : []),
    {
      resolve: '@medusajs/index'
    },
    {
      resolve: '@medusajs/medusa/payment',
      options: {
        providers: [
          {
            resolve: "./src/modules/payment-iyzico",
            id: "iyzico",
          },
          {
            resolve: "./src/modules/payment-paytr",
            id: "paytr",
          },
          {
            resolve: "./src/modules/payment-stripe",
            id: "stripe",
          },
          ...(stripePaymentsEnabled ? [{
            resolve:
              '@mercurjs/payment-stripe-connect/providers/stripe-connect',
            id: 'stripe-connect',
            options: {
              apiKey: stripeSecretKey,
              webhookSecret: stripeWebhookSecret
            }
          }] : [])
        ]
      }
    },
    {
      resolve: '@medusajs/medusa/notification',
      options: {
        providers: [
          ...(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL ? [{
            resolve: '@mercurjs/resend/providers/resend',
            id: 'resend',
            options: {
              channels: ['email'],
              api_key: process.env.RESEND_API_KEY,
              from: process.env.RESEND_FROM_EMAIL
            }
          }] : []),
          {
            resolve: '@medusajs/medusa/notification-local',
            id: 'local',
            options: {
              channels: ['feed', 'seller_feed']
            }
          }
        ]
      }
    }
  ]
})
