# 🚀 Quick Deployment Commands

## Git Setup (If not done)
```bash
git init
git add .
git commit -m "Initial commit - Attendance System"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

## Generate JWT Secret
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Update Remaining Frontend Files
```bash
node scripts/update-api-config.js
```

## Test Backend Locally
```bash
cd backend
npm install
node src/server.js
# Visit: http://localhost:3001/api/health
```

## Test Frontend Locally
```bash
cd web-dashboard
npm install
npm start
# Visit: http://localhost:3000
```

## Build Frontend for Production
```bash
cd web-dashboard
npm run build
# Creates optimized production build
```

---

## Environment Variables Quick Copy

### Render (Backend)
```env
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://postgres.[PROJECT]:[PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true
JWT_SECRET=[Generated from command above]
CORS_ORIGIN=https://your-app.vercel.app
RATE_LIMIT_MAX=1000
RATE_LIMIT_WINDOW_MS=900000
```

### Vercel (Frontend)
```env
REACT_APP_API_URL=https://attendance-backend.onrender.com/api
```

---

## Deployment URLs
After deployment, save these:

```
Frontend:  https://______________.vercel.app
Backend:   https://______________.onrender.com
Database:  aws-0-ap-southeast-1.pooler.supabase.com
```

---

## Quick Test Endpoints

```bash
# Health Check
curl https://your-backend.onrender.com/api/health

# Test with Student ID (after deployment)
curl -X POST https://your-backend.onrender.com/api/student/login \
  -H "Content-Type: application/json" \
  -d '{"studentId": "24CSR277"}'
```

---

## Files Created for Deployment

✅ **vercel.json** - Vercel configuration (frontend only)
✅ **render.yaml** - Render configuration (backend)
✅ **web-dashboard/src/config/api.js** - Centralized API config
✅ **web-dashboard/.env.production** - Frontend env template
✅ **backend/.env.production.example** - Backend env template
✅ **.gitignore** - Prevents sensitive files from being committed
✅ **DEPLOYMENT_GUIDE.md** - Complete deployment instructions
✅ **DEPLOYMENT_CHECKLIST.md** - Step-by-step checklist
✅ **scripts/update-api-config.js** - Helper script
✅ **backend health endpoint** - /api/health for monitoring

---

## Most Common Issues & Fixes

| Issue | Fix |
|-------|-----|
| CORS Error | Update CORS_ORIGIN in Render to match Vercel URL |
| 502 Bad Gateway | Wait 60s (Render free tier waking up) |
| Build Failed | Check root directory set correctly |
| API Not Found | Verify REACT_APP_API_URL in Vercel |
| DB Connection Failed | Check DATABASE_URL format in Render |

---

## Support Resources

- **Vercel**: https://vercel.com/docs
- **Render**: https://render.com/docs
- **Supabase**: https://supabase.com/docs

---

**📖 Full Guide:** See [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)
**✅ Checklist:** See [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md)
