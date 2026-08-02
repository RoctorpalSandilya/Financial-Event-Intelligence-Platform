import time as time_module
from functools import wraps

def measure_latency(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        start = time_module.perf_counter()
        result = func(*args, **kwargs)
        latency = time_module.perf_counter() - start
        print(f"[{func.__name__}] took {latency:.4f} seconds")
        return result
    return wrapper