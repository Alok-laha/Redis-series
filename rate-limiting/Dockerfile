FROM node:20-alpine
WORKDIR /usr/src/app
COPY package*.json ./
RUN npm install
COPY . .
# Define the start command in package.json as "start": "node --watch server.js"
# or use "nodemon server.js" if you prefer nodemon
CMD [ "npm", "run", "dev" ]
