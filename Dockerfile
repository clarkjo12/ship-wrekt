FROM node:22-alpine
WORKDIR /app
COPY match ./match
RUN npm install ws@8
ENV PORT=8080
EXPOSE 8080
CMD ["node", "match/sea.mjs"]
