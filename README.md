# ReLoop — Community Buy & Sell Marketplace

ReLoop is a full-stack community buy and sell marketplace designed to make buying and selling pre-owned products easier, safer, and more accessible.

The platform connects buyers and sellers through a secure marketplace with product listings, seller verification, order management, online payments, reviews, notifications, analytics, and an AI-powered shopping assistant.

---

## Project Information

| Information | Details |
|---|---|
| Project Name | ReLoop |
| Project Type | Full-Stack Web Application |
| Category | Community Buy & Sell Marketplace |
| Frontend | Next.js 16 |
| Backend | Node.js + Express.js |
| Database | MongoDB |
| Authentication | Better Auth + JWT |
| Payment Gateway | Stripe |
| AI Integration | Google Gemini |

## GitHub Repositories

| Repository | Link |
|---|---|
| Frontend (Client) | [reloop-client](https://github.com/waliullah9277/reloop-client) |
| Backend (Server) | [reloop-server](https://github.com/waliullah9277/reloop-server) |

## Live Application

- **Live Website:** https://reloop-client.vercel.app/
- **Backend API:** https://reloop-server.vercel.app/api/health

---

# Project Purpose

The purpose of ReLoop is to create a community-based online marketplace where users can buy and sell products through a user-friendly and secure platform.

Buyers can explore products, search by category, filter listings, purchase products, track orders, and submit reviews after receiving their orders.

Sellers can apply for verification, publish product listings, manage sales, process orders, and monitor their earnings.

Administrators can manage users, seller applications, product listings, categories, orders, payments, reviews, and marketplace analytics.

---

# Key Features

## 1. Authentication and Authorization

- User registration and login.
- Buyer and Seller role selection during registration.
- Better Auth authentication.
- Persistent authenticated sessions.
- JWT-based API authentication.
- Role-based access control (RBAC).
- Protected dashboard pages and backend APIs.
- Secure logout.
- Seller verification and approval workflow.

## 2. Marketplace

- Dynamic product listings.
- Featured products.
- Product details pages.
- Category-based browsing.
- Advanced product search.
- Filtering and sorting.
- Server-side pagination.
- Product condition and location information.
- Wishlist management.

## 3. Buyer Dashboard

- Buyer dashboard overview.
- My Orders.
- Order details and tracking.
- Mark order as delivered.
- Wishlist management.
- Review submission for delivered orders.
- Buyer profile management.
- Become a Seller application.

## 4. Seller Dashboard

- Seller dashboard overview.
- Create product listings.
- Edit and manage listings.
- Listing approval status.
- Manage received orders.
- Update shipment and delivery status.
- Sales and earnings overview.
- Seller profile management.
- Seller purchase management.

## 5. Seller Verification

- Seller application submission.
- Business information management.
- National ID (NID) document upload.
- Private document storage.
- Admin approval and rejection.
- Seller application status tracking.
- Pending sellers cannot access approved-seller features.

## 6. Admin Dashboard

- Platform statistics.
- User management.
- Seller application management.
- Seller approval and rejection.
- Product listing management.
- Category management.
- Order management.
- Payment and transaction management.
- Review moderation.
- Monthly listing and order analytics.
- Revenue reports.
- Popular category analytics.

## 7. Payment Integration

- Stripe Checkout integration.
- Server-side payment verification.
- Stripe webhook handling.
- Unique transaction tracking.
- Payment status management.
- Refund management.
- Duplicate payment protection.
- Prevention of multiple successful payments for the same order.

## 8. AI Shopping Assistant

- Google Gemini-powered AI assistant.
- Product discovery assistance.
- Marketplace-related questions and answers.
- Limited guest access before login.
- Authenticated user access.

## 9. Additional Features

- Notification system.
- Responsive user interface.
- Toast notifications.
- Loading and empty states.
- Custom 404 page.
- Unauthorized access page.
- About Us page.
- Contact page.
- Terms and Conditions page.
- Responsive navigation and footer.

---

# Technology Stack

## Frontend Technologies

| Technology | Purpose |
|---|---|
| Next.js 16 | Frontend framework |
| React 19 | UI development |
| TypeScript | Type safety |
| Tailwind CSS 4 | Styling |
| shadcn/ui | UI components |
| Better Auth | Authentication |
| MongoDB | Database connection |
| Google Gemini | AI Shopping Assistant |
| Stripe | Payment integration |
| Motion | Animations |
| Lucide React | Icons |
| React Icons | Additional icons |
| Sonner | Toast notifications |
| Next Themes | Theme management |

## Backend Technologies

| Technology | Purpose |
|---|---|
| Node.js | Runtime environment |
| Express.js 5 | REST API framework |
| TypeScript | Type safety |
| MongoDB | Database |
| JOSE | JWT verification |
| Stripe | Payment processing |
| Multer | File upload handling |
| Sharp | Image processing |
| Helmet | HTTP security headers |
| CORS | Cross-origin resource sharing |
| Morgan | HTTP request logging |
| Zod | Data validation |
| dotenv | Environment configuration |

---

# Project Architecture

ReLoop follows a separate frontend and backend repository architecture.

```text
ReLoop/
│
├── reloop-client/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   │   ├── (main)/
│   │   │   ├── api/
│   │   │   ├── about/
│   │   │   ├── contact/
│   │   │   ├── dashboard/
│   │   │   │   ├── admin/
│   │   │   │   ├── buyer/
│   │   │   │   └── seller/
│   │   │   ├── login/
│   │   │   ├── register/
│   │   │   └── terms/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── lib/
│   │   └── services/
│   ├── package.json
│   └── README.md
│
└── reloop-server/
    ├── src/
    │   ├── config/
    │   ├── middleware/
    │   ├── modules/
    │   │   ├── admin/
    │   │   ├── auth/
    │   │   ├── buyer/
    │   │   ├── categories/
    │   │   ├── listings/
    │   │   ├── notifications/
    │   │   ├── orders/
    │   │   ├── payments/
    │   │   ├── reviews/
    │   │   ├── seller/
    │   │   └── userManagement/
    │   ├── utils/
    │   ├── app.ts
    │   └── server.ts
    ├── server.ts
    └── package.json
```

---

# Installation and Setup

## Prerequisites

Make sure the following are installed:

- Node.js
- npm
- Git
- MongoDB Atlas account or MongoDB connection string
- Stripe account for payment integration
- Google Gemini API key
- ImgBB API key for image uploads

## 1. Clone the Frontend Repository

```bash
git clone https://github.com/waliullah9277/reloop-client.git

cd reloop-client
```

## 2. Install Frontend Dependencies

```bash
npm install
```

## 3. Configure Frontend Environment Variables

Create a `.env.local` file in the client root directory.

```env
NEXT_PUBLIC_API_URL=http://localhost:5000
NEXT_PUBLIC_APP_URL=http://localhost:3000

BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=YOUR_BETTER_AUTH_SECRET

MONGODB_URI=YOUR_MONGODB_CONNECTION_STRING
DATABASE_NAME=reloop

GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GEMINI_MODEL=YOUR_GEMINI_MODEL

CHATBOT_GUEST_SECRET=YOUR_LONG_RANDOM_SECRET
CHATBOT_GUEST_FREE_MESSAGES=2
```

Replace the placeholder values with your actual credentials.

**Important:** Never commit your `.env.local` file or expose secret keys in public repositories.

## 4. Start the Frontend Development Server

```bash
npm run dev
```

Frontend URL:

```text
http://localhost:3000
```

---

# Backend Setup

## 1. Clone the Backend Repository

Open another terminal:

```bash
git clone https://github.com/waliullah9277/reloop-server.git

cd reloop-server
```

## 2. Install Backend Dependencies

```bash
npm install
```

## 3. Configure Backend Environment Variables

Create a `.env` file in the server root directory.

```env
PORT=5000

CLIENT_URL=http://localhost:3000

MONGODB_URI=YOUR_MONGODB_CONNECTION_STRING
DATABASE_NAME=reloop

BETTER_AUTH_SECRET=YOUR_BETTER_AUTH_SECRET
BETTER_AUTH_URL=http://localhost:3000

AUTH_JWKS_URL=http://localhost:3000/api/auth/jwks
AUTH_ISSUER=http://localhost:3000
AUTH_AUDIENCE=http://localhost:3000

IMGBB_API_KEY=YOUR_IMGBB_API_KEY

STRIPE_SECRET_KEY=YOUR_STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET=YOUR_STRIPE_WEBHOOK_SECRET
```

Replace all placeholder values with the appropriate credentials.

**Important:** Never commit your `.env` file or expose private API keys.

## 4. Start the Backend Development Server

```bash
npm run dev
```

Backend URL:

```text
http://localhost:5000
```

Health check:

```text
http://localhost:5000/api/health
```

---

# NPM Dependencies

The following dependency lists are taken from the Client and Server `package.json` files.

## Frontend Dependencies

### Production Dependencies

```json
{
  "@base-ui/react": "^1.10.0",
  "@better-auth/mongo-adapter": "^1.7.31",
  "@google/genai": "^3.12.0",
  "better-auth": "^1.7.31",
  "class-variance-authority": "^0.7.1",
  "cn": "^0.5.2",
  "lucide-react": "^1.95.0",
  "mongodb": "^7.10.1",
  "motion": "^15.0.3",
  "next": "16.5.3",
  "next-themes": "^0.4.6",
  "react": "19.3.1",
  "react-dom": "19.3.1",
  "react-icons": "^5.7.0",
  "shadcn": "^4.24.1",
  "sonner": "^2.0.8",
  "tw-animate-css": "^1.5.0"
}
```

### Development Dependencies

```json
{
  "@tailwindcss/turbopack": "4.3.3",
  "@types/node": "^20",
  "@types/react": "^19",
  "@types/react-dom": "^19",
  "eslint": "^10",
  "eslint-config-next": "16.5.3",
  "tailwindcss": "4.3.3",
  "typescript": "^5"
}
```

## Backend Dependencies

### Production Dependencies

```json
{
  "cors": "^2.8.6",
  "dotenv": "^18.0.10",
  "express": "^5.3.0",
  "helmet": "^9.0.0",
  "jose": "^6.3.1",
  "mongodb": "^8.0.0",
  "morgan": "^1.12.1",
  "multer": "^2.5.0",
  "sharp": "^0.35.6",
  "stripe": "^23.4.0",
  "zod": "^4.6.7"
}
```

### Development Dependencies

```json
{
  "@types/cors": "^2.8.19",
  "@types/express": "^5.0.6",
  "@types/morgan": "^1.9.10",
  "@types/multer": "^2.3.0",
  "@types/node": "^26.6.12",
  "tsx": "^4.23.16",
  "typescript": "^7.1.2"
}
```

---

# Available NPM Scripts

## Frontend Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build frontend for production |
| `npm run start` | Start production frontend |
| `npm run lint` | Run ESLint |

## Backend Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start backend in watch mode |
| `npm run build` | Compile TypeScript |
| `npm start` | Start compiled backend server |

---

# Backend API Overview

The backend exposes REST API routes for the following modules:

| API Endpoint | Purpose |
|---|---|
| `/api/health` | API health check |
| `/api/notifications` | Notification management |
| `/api/admin/dashboard` | Admin dashboard statistics |
| `/api/admin/seller-applications` | Seller verification management |
| `/api/admin/users` | Admin user management |
| `/api/admin/listings` | Admin listing management |
| `/api/admin/orders` | Admin order management |
| `/api/admin/reviews` | Admin review management |
| `/api/admin/reports` | Admin reports and analytics |
| `/api/admin/categories` | Admin category management |
| `/api/admin/profile` | Admin profile management |
| `/api/buyer/profile` | Buyer profile management |
| `/api/seller-applications` | Seller application operations |
| `/api/seller/profile` | Seller profile management |
| `/api/seller/dashboard` | Seller dashboard statistics |
| `/api/seller/listings` | Seller listing management |
| `/api/seller/orders` | Seller order management |
| `/api/categories` | Public category operations |
| `/api/listings` | Public marketplace listings |
| `/api/orders` | Buyer order management |
| `/api/reviews` | Buyer review operations |
| `/api/sellers` | Seller review information |
| `/api/wishlist` | Wishlist management |
| `/api/payments` | Payment and checkout operations |
| `/api/payments/webhook` | Stripe webhook |

Protected routes require valid authentication and the appropriate role.

---

# Stripe Payment Integration

ReLoop uses Stripe Checkout for online payments.

### Payment Features

- Secure Stripe Checkout session creation.
- Server-side payment verification.
- Webhook signature verification.
- Unique transaction tracking.
- Payment status management.
- Duplicate payment prevention.
- Refund management.

### Stripe Webhook Endpoint

```text
POST /api/payments/webhook
```

Configure the webhook endpoint in your Stripe dashboard and add its signing secret to `STRIPE_WEBHOOK_SECRET`.

The webhook endpoint must receive the raw request body for signature verification.

---

# Database Collections

ReLoop uses MongoDB for storing marketplace data.

| Collection | Description |
|---|---|
| `users` | User information, roles, and account status |
| `categories` | Product categories |
| `listings` | Marketplace product listings |
| `orders` | Buyer and seller order information |
| `payments` | Payment transaction records |
| `reviews` | Buyer reviews and ratings |
| `sellerApplications` | Seller verification applications |
| `notifications` | User notification records |

Better Auth also manages its authentication-related data.

---

# Security Features

- JWT token verification.
- Role-based access control.
- Protected frontend routes.
- Protected backend APIs.
- Resource ownership verification.
- Server-side request validation.
- Private seller document storage.
- Secure environment variable management.
- Server-side payment verification.
- Stripe webhook signature verification.
- Duplicate payment protection.
- Prevention of unauthorized resource access.

---

# Test Accounts

Use dedicated test accounts for project evaluation.

| Role | Email | Password |
|---|---|---|
| Admin | [Add admin test email] | [Add admin test password] |
| Approved Seller | [Add seller test email] | [Add seller test password] |
| Buyer | [Add buyer test email] | [Add buyer test password] |

Add the actual test account credentials before submission.

Do not publish personal account credentials.

---

# Development Workflow

For local development, run the frontend and backend in separate terminals.

### Terminal 1 — Frontend

```bash
cd reloop-client
npm run dev
```

### Terminal 2 — Backend

```bash
cd reloop-server
npm run dev
```

The frontend communicates with the backend through the configured API URL.

---

# Author

**Project:** ReLoop — Community Buy & Sell Marketplace

**Frontend Repository:**  
https://github.com/waliullah9277/reloop-client

**Backend Repository:**  
https://github.com/waliullah9277/reloop-server

---

# License

This project was developed for educational and academic purposes.

All rights reserved to the respective project contributors.