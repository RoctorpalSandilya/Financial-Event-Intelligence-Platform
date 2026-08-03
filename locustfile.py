from locust import HttpUser, task, between
import random

TICKERS = ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "META", "TSLA"]

class FinNewsUser(HttpUser):
    wait_time = between(1, 4)

    def on_start(self):
        """Login and store the JWT token"""
        response = self.client.post("/auth/login", data={
            "username": "roctotpal",        
            "password": "RS.x36.0"     
        })

        if response.status_code == 200:
            self.token = response.json().get("access_token")
            self.headers = {"Authorization": f"Bearer {self.token}"}
        else:
            print("Login failed:", response.status_code, response.text)
            self.headers = {}
            self.token = None

    def get_random_ticker(self):
        return random.choice(TICKERS)

    @task(5)
    def get_news(self):
        ticker = self.get_random_ticker()
        with self.client.get(
            f"/news/{ticker}",
            headers=self.headers,
            name="/news/{ticker}",
            catch_response=True
        ) as response:
            if response.status_code != 200:
                response.failure(f"Failed with {response.status_code}")

    @task(4)
    def get_features(self):
        ticker = self.get_random_ticker()
        with self.client.get(
            f"/features/{ticker}",
            headers=self.headers,
            name="/features/{ticker}",
            catch_response=True
        ) as response:
            if response.status_code != 200:
                response.failure(f"Failed with {response.status_code}")

    @task(3)
    def predict(self):
        ticker = self.get_random_ticker()
        with self.client.get(
            f"/predict/{ticker}",
            headers=self.headers,
            name="/predict/{ticker}",
            catch_response=True
        ) as response:
            if response.status_code != 200:
                response.failure(f"Failed with {response.status_code}")

    @task(2)
    def forecast(self):
        ticker = self.get_random_ticker()
        with self.client.get(
            f"/forecast/{ticker}",
            headers=self.headers,
            name="/forecast/{ticker}",
            catch_response=True
        ) as response:
            if response.status_code != 200:
                response.failure(f"Failed with {response.status_code}")

    @task(1)
    def candlesticks(self):
        ticker = self.get_random_ticker()
        with self.client.get(
            f"/candlesticks/{ticker}/1day",
            headers=self.headers,
            name="/candlesticks/{ticker}/1day",
            catch_response=True
        ) as response:
            if response.status_code != 200:
                response.failure(f"Failed with {response.status_code}")