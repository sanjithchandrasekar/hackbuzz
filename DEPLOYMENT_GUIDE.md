# 🚀 Deployment Guide - Attendance System

## Overview
This guide covers deploying the attendance system with:
- **Frontend**: Vercel (React)
- **Backend**: Render (Node.js/Express)
- **Database**: Supabase PostgreSQL (Already configured)

---

## Part 1: Deploy Backend to Render

### Step 1: Prepare Backend
1. Ensure all changes are committed to Git
2. Push to GitHub/GitLab repository

### Step 2: Create Render Account
1. Go to https://render.com
2. Sign up or log in
3. Click "New +" → "Web Service"

### Step 3: Connect Repository
1. Connect your GitHub/GitLab account
2. Select the `Attendance1` repository
3. Click "Connect"

### Step 4: Configure Web Service
Fill in the following details:

**Basic Settings:**
- **Name**: `attendance-backend`
- **Region**: `Singapore` (or closest to your users)
- **Branch**: `main` (or your default branch)
- **Root Directory**: `backend` (IMPORTANT!)
- **Environment**: `Node`
- **Build Command**: `npm install`
- **Start Command**: `node src/server.js`

**Instance Type:**
- Select **Free** (or paid if needed)

### Step 5: Add Environment Variables
Click "Advanced" → "Add Environment Variable" and add these:

```bash
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://postgres.[YOUR-PROJECT]:[PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true
JWT_SECRET=your-super-secret-jwt-key-minimum-32-characters-long
CORS_ORIGIN=https://your-app-name.vercel.app
RATE_LIMIT_MAX=1000
RATE_LIMIT_WINDOW_MS=900000
```

**Important:** 
- Get `DATABASE_URL` from your Supabase project settings → Database → Connection String (Transaction Mode)
- Generate a strong `JWT_SECRET`: You can use: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- You'll update `CORS_ORIGIN` after deploying frontend

### Step 6: Deploy
1. Click "Create Web Service"
2. Wait 5-10 minutes for deployment
3. Note your backend URL: `https://attendance-backend.onrender.com`

### Step 7: Verify Backend
1. Visit: `https://attendance-backend.onrender.com/api/health`
2. You should see: `{"status":"healthy","database":"connected"}`

---

## Part 2: Deploy Frontend to Vercel

### Step 1: Update API Configuration
**BEFORE deploying**, update the API URL in your code:

1. Open `web-dashboard/src/config/api.js`
2. Update the fallback URL to your Render backend:
   ```javascript
   return process.env.REACT_APP_API_URL || 'https://attendance-backend.onrender.com/api';
   ```

### Step 2: Create Vercel Account
1. Go to https://vercel.com
2. Sign up with GitHub/GitLab
3. Click "Add New" → "Project"

### Step 3: Import Repository
1. Select the `Attendance1` repository
2. Click "Import"

### Step 4: Configure Project
**Framework Preset:** Create React App

**Root Directory:** `web-dashboard` (Click "Edit" and set this!)

**Build & Output Settings:**
- Build Command: `npm run build` (auto-detected)
- Output Directory: `build` (auto-detected)
- Install Command: `npm install` (auto-detected)

### Step 5: Add Environment Variables
Click "Environment Variables" and add:

**Variable**: `REACT_APP_API_URL`  
**Value**: `https://attendance-backend.onrender.com/api`

**For All Environments:** ✅ Production, Preview, Development

### Step 6: Deploy
1. Click "Deploy"
2. Wait 2-5 minutes
3. Note your frontend URL: `https://your-app-name.vercel.app`

### Step 7: Update CORS in Backend
1. Go back to Render dashboard
2. Open "attendance-backend" service
3. Go to "Environment" tab
4. Update `CORS_ORIGIN` to: `https://your-app-name.vercel.app`
5. Save changes (Render will auto-redeploy)

---

## Part 3: Verify Full System

### Test Checklist:

1. **Frontend Loads:**
   - Visit: `https://your-app-name.vercel.app`
   - Should see login page

2. **Student Login:**
   - Try logging in with student ID: `24CSR277`
   - Should load dashboard

3. **Faculty Login:**
   - Try logging in with faculty credentials
   - Should load faculty dashboard

4. **API Health:**
   - Visit: `https://attendance-backend.onrender.com/api/health`
   - Should return: `{"status":"healthy"}`

5. **Database Connection:**
   - Check logs in Render dashboard
   - Should see: "Database initialized successfully"

---

## Part 4: Update ESP32 Beacon (Optional)

If you're using the ESP32 beacon, update the backend URL:

**File:** `ESP32_Beacon/ESP32_Attendance_Beacon.ino`

Change:
```cpp
const char* serverIP = "10.78.19.114";     // OLD
const int serverPort = 3001;

// To:
const char* serverHost = "attendance-backend.onrender.com";  // NEW
const int serverPort = 443;  // HTTPS
const char* apiEndpoint = "/api/beacon/otp";
```

Update the `fetchOTPFromServer()` function to use HTTPS:
```cpp
HTTPClient http;
http.begin("https://" + String(serverHost) + apiEndpoint);
```

---

## Troubleshooting

### Frontend shows "Failed to fetch"
- Check CORS_ORIGIN in Render backend
- Verify REACT_APP_API_URL in Vercel environment variables
- Check browser console for exact error

### Backend shows "Database disconnected"
- Verify DATABASE_URL in Render
- Check Supabase is running
- Test connection from Render logs

### 502 Bad Gateway on Render
- Check "Logs" tab in Render
- Verify start command: `node src/server.js`
- Ensure PORT is set to 3001

### Render Free Tier Spins Down
- Free tier sleeps after 15 min of inactivity
- First request takes 30-60 seconds to wake up
- Upgrade to paid plan for always-on service

---

## Cost Breakdown

**Current Setup (Free Tier):**
- ✅ Supabase: Free (500MB database, 2GB bandwidth)
- ✅ Vercel: Free (100GB bandwidth, unlimited deploys)
- ✅ Render: Free (750 hours/month, spins down after inactivity)

**Total Monthly Cost: $0** 🎉

**Recommended Upgrades (If Needed):**
- Render: $7/month (always-on, faster CPU)
- Supabase: $25/month (8GB database, unlimited API requests)
- Vercel: $20/month (unlimited bandwidth, priority builds)

---

## Quick Reference - URLs & Credentials

### Your Deployment URLs:
```
Frontend:  https://[your-app-name].vercel.app
Backend:   https://attendance-backend.onrender.com
Database:  aws-0-ap-southeast-1.pooler.supabase.com
```

### Environment Variables Summary:

**Vercel (Frontend):**
```bash
REACT_APP_API_URL=https://attendance-backend.onrender.com/api
```

**Render (Backend):**
```bash
NODE_ENV=production
PORT=3001
DATABASE_URL=[Supabase Connection String]
JWT_SECRET=[Random 32-char string]
CORS_ORIGIN=https://[your-vercel-app].vercel.app
```

---

## Next Steps After Deployment

1. **Test thoroughly** with different users
2. **Set up monitoring** (Render has built-in monitoring)
3. **Configure custom domain** (Optional, in Vercel settings)
4. **Set up SSL** (Auto-handled by both Vercel and Render)
5. **Backup database** regularly (Supabase has point-in-time recovery)

---

## Support & Documentation

- **Vercel Docs**: https://vercel.com/docs
- **Render Docs**: https://render.com/docs
- **Supabase Docs**: https://supabase.com/docs

---

**🎉 Congratulations! Your attendance system is now live in production!**
