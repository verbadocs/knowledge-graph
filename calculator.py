import math

def add(a, b):
    return a + b

def multiply(a, b):
    return a * b

def divide(a, b):
    if b == 0:
        raise ValueError("Cannot divide by zero")
    return a / b

def power(a, b):
    return a ** b

def square_root(a):
    if a < 0:
        raise ValueError("Cannot calculate square root of negative number")
    return a ** 0.5

def modulo(a, b):
    if b == 0:
        raise ValueError("Cannot calculate modulo with zero")
    return a % b

def sin(x):
    return math.sin(x)

def cos(x):
    return math.cos(x)

def tan(x):
    return math.tan(x)

def log(x):
    if x <= 0:
        raise ValueError("Cannot calculate log of non-positive number")
    return math.log(x)

def log10(x):
    if x <= 0:
        raise ValueError("Cannot calculate log10 of non-positive number")
    return math.log10(x)

def factorial(n):
    if n < 0:
        raise ValueError("Cannot calculate factorial of negative number")
    return math.factorial(int(n))

def abs_value(x):
    return abs(x)