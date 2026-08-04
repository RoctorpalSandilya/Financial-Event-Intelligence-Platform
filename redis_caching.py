# redis_client.py
import redis
import json
import hashlib
import pickle
import numpy as np
from functools import wraps

client = redis.Redis(host="localhost", port=6379, db=0, decode_responses=False)

def cache(ttl_seconds: int = 3600):
    def decorator(func):
        @wraps(func)
        def wrapper(*args, **kwargs):
            # Only use serializable arguments for the key
            key_parts = [func.__name__]
            
            # Add positional args (skip `self` or dependency objects)
            for arg in args:
                if isinstance(arg, (str, int, float, bool)):
                    key_parts.append(str(arg))
            
            # Add keyword arguments
            for k, v in sorted(kwargs.items()):
                if isinstance(v, (str, int, float, bool)):
                    key_parts.append(f"{k}={v}")
            
            cache_key = "cache:" + hashlib.md5("|".join(key_parts).encode()).hexdigest()

            try:
                cached = client.get(cache_key)
                if cached:
                    print(f"  [CACHE HIT] {func.__name__}")
                    return pickle.loads(cached)
            except Exception:
                pass

            result = func(*args, **kwargs)

            try:
                client.setex(cache_key, ttl_seconds, pickle.dumps(result))
                print(f"  [CACHE SET] {func.__name__}")
            except Exception:
                pass

            return result
        return wrapper
    return decorator