# The heath-backend container image: saves each user's project (#56), on port 8080, as a non-root user.
#
# No dependencies and no build step: Node runs the TypeScript files directly, with its own HTTP server and SQLite.
# The projects file lives in /data, which the VM mounts as a volume so it survives every new image.
#
# Build locally (from the repository's root):  docker build -t heath-backend backend
# Run locally:  docker run --rm -p 8787:8080 -v heath-data:/data heath-backend
#   then e.g.:  curl -H "X-Ace-User: abcde" http://localhost:8787/api/me
FROM node:26-alpine

WORKDIR /app
# Only the server's files, not the tests.
COPY package.json api.ts projects.ts server.ts main.ts ./

# /data belongs to the image's ordinary user, so a new, empty volume mounted there is writable by it.
RUN mkdir /data && chown node:node /data
USER node
ENV NODE_ENV=production HEATH_DB=/data/heath.db PORT=8080 HOST=0.0.0.0
EXPOSE 8080
VOLUME /data

CMD ["node", "main.ts"]
