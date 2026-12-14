import json
import re


TOKEN = re.compile(r'"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\w+|[{}\[\]=,;]|\S')


class Reader:
    def __init__(self, source):
        self.tokens = iter(TOKEN.findall(source))
        self.current = next(self.tokens, None)

    def take(self, expected=None):
        token = self.current
        if token is None or (expected and token != expected):
            raise ValueError(f"Expected {expected or 'value'}, got {token}")
        self.current = next(self.tokens, None)
        return token

    def value(self):
        if self.current != "{":
            token = self.take()
            return None if token == "nil" else json.loads(token)
        self.take("{")
        fields = {}
        index = 1
        while self.current != "}":
            if self.current == "[":
                self.take()
                key = self.value()
                self.take("]")
                self.take("=")
            elif self.current.isidentifier() and self.current not in ("true", "false", "nil"):
                key = self.take()
                self.take("=")
            else:
                key = index
                index += 1
            fields[key] = self.value()
            if self.current != "}":
                if self.current not in (",", ";"):
                    raise ValueError("Missing table separator")
                self.take()
        self.take("}")
        if fields and fields.keys() == set(range(1, len(fields) + 1)):
            return [fields[i] for i in range(1, len(fields) + 1)]
        return {str(k): v for k, v in fields.items()}


def read_table(path):
    source = path.read_text(encoding="utf-8-sig")
    reader = Reader(source[source.index("{"):])
    value = reader.value()
    if reader.current is not None:
        raise ValueError("Unexpected content after table")
    return value
