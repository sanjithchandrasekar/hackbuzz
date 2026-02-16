# 📋 Pre-Deployment Checklist

## Before You Deploy - Complete These Steps:

### ✅ 1. Prepare Git Repository
- [ ] Create GitHub/GitLab repository if not exists
- [ ] Add all files: `git add .`
- [ ] Commit changes: `git commit -m "Prepare for deployment"`
- [ ] Push to remote: `git push origin main`

### ✅ 2. Update API Configuration
- [ ] Edit `web-dashboard/src/config/api.js`
- [ ] Replace backend URL with your Render URL (after backend deployment)
- [ ] Run: `node scripts/update-api-config.js` to update remaining files

### ✅ 3. Get Supabase Credentials Ready
- [ ] Log in to https://supabase.com
- [ ] Go to Project Settings → Database
- [ ] Copy "Connection String" (Transaction Mode)
- [ ] Keep it ready for Render environment variables

### ✅ 4. Generate JWT Secret
Run this command:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
- [ ] Save the output - you'll need it for Render

---

## Deployment Order (Important!)

### 🔴 Step 1: Deploy Backend First
1. [ ] Go to https://render.com
2. [ ] Create new Web Service
3. [ ] Connect repository
4. [ ] Set root directory: `backend`
5. [ ] Add environment variables (see DEPLOYMENT_GUIDE.md)
6. [ ] Deploy and note the URL: `https://attendance-backend.onrender.com`

### 🔵 Step 2: Update Frontend Config
1. [ ] Open `web-dashboard/src/config/api.js`
2. [ ] Update return URL to your Render backend
3. [ ] Commit and push: `git commit -am "Update API URL" && git push`

### 🟢 Step 3: Deploy Frontend
1. [ ] Go to https://vercel.com
2. [ ] Create new project
3. [ ] Connect repository
4. [ ] Set root directory: `web-dashboard`
5. [ ] Add `REACT_APP_API_URL` environment variable
6. [ ] Deploy and note the URL: `https://your-app.vercel.app`

### 🟡 Step 4: Update CORS
1. [ ] Go back to Render dashboard
2. [ ] Update `CORS_ORIGIN` to your Vercel URL
3. [ ] Save (auto-redeploys)

---

## Post-Deployment Testing

### Test Each Feature:
- [ ] Visit frontend URL - loads correctly
- [ ] Student login works
- [ ] Faculty login works
- [ ] Attendance marking works
- [ ] Dashboard loads data
- [ ] Check `https://your-backend.onrender.com/api/health` returns healthy

---

## Optional: Update ESP32 Beacon
- [ ] Update serverHost in Arduino code
- [ ] Change to HTTPS (port 443)
- [ ] Re-upload to ESP32

---

## Troubleshooting Quick Fixes

**Frontend shows "Network Error"**
→ Check CORS_ORIGIN in Render matches your Vercel URL

**Backend shows 503**
→ Wait 60 seconds (Free tier wakes up from sleep)

**Database connection failed**
→ Verify DATABASE_URL in Render environment variables

---

## 🎉 You're Ready!

Once all checkboxes are ✅, follow the detailed steps in:
📖 **DEPLOYMENT_GUIDE.md**

---

## Need Help?
- Backend issues: Check Render logs
- Frontend issues: Check Vercel logs
- Database issues: Check Supabase dashboard
