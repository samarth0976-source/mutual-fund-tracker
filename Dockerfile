# Build Stage
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install all dependencies (including devDependencies for build)
RUN npm ci

# Copy source code
COPY . .

# Build the frontend
RUN npm run build

# Production Stage
FROM node:22-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install only production dependencies
RUN npm ci --omit=dev

# Copy built frontend from builder stage
COPY --from=builder /app/dist ./dist

# Copy backend source code
COPY server.js ./
COPY models ./models
COPY lib ./lib
COPY routes ./routes

# Run without root rights. /data holds users.json when no MongoDB is configured.
RUN addgroup -S appgroup && adduser -S appuser -G appgroup && mkdir /data && chown appuser /data
ENV USERS_FILE=/data/users.json PORT=3000
USER appuser

# Expose the port
EXPOSE 3000

# Start the application
CMD ["node", "server.js"]
