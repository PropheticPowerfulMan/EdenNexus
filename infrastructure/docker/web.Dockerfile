FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ARG API_INTERNAL_URL=http://api:8000
ENV API_INTERNAL_URL=${API_INTERNAL_URL}
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/ packages/
RUN npm ci
COPY apps/web/ apps/web/
# Include only management interface source in the build fingerprint. The
# runtime stage receives the compiled web app, never these Django inputs.
COPY apps/api/templates/admin/*.html apps/api/templates/admin/
COPY apps/api/core/templates/management/*.html apps/api/core/templates/management/
COPY apps/api/core/static/management/*.css apps/api/core/static/management/*.js apps/api/core/static/management/*.svg apps/api/core/static/management/
RUN npm run build --workspace apps/web

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
RUN addgroup -S eden && adduser -S eden -G eden
COPY --from=build --chown=eden:eden /app/apps/web/.next/standalone ./
COPY --from=build --chown=eden:eden /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=eden:eden /app/apps/web/public ./apps/web/public
USER eden
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

